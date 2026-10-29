import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Duration, Effect, Either, Option, Predicate, Schedule, Schema } from "effect";
import * as Y from "yjs";
import {
  STORY_COLLAB_COMPACT_UPDATE_BYTES,
  STORY_COLLAB_COMPACT_UPDATE_COUNT,
} from "#collab/config";
import { LOAD_ORIGIN } from "#collab/host/origins";
import { StoryEditSink } from "#collab/owner/editSink";
import {
  mirrorTitle,
  stampState,
  syncCitations,
  syncGates,
  upsertViews,
} from "#collab/owner/flushRows";
import { applyBlockOrigins } from "#collab/owner/originRows";
import { appendWriteMemo, decodeWriteMemo } from "#collab/owner/writeMemo";
import { decodeUpdate, encodeState, encodeUpdate, mergeUpdates } from "#collab/owner/yjs";
import { fencedTransaction } from "#collab/ownership/fence";
import { type FlushOptions, StoryNotFoundError } from "#collab/types";

const FLUSH_RETRY = Schedule.exponential("50 millis").pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(3)),
);

const SEARCH_SYNC_REQUEST_TIMEOUT = Duration.seconds(2);

const isTransientDbFailure = Predicate.or(
  Predicate.isTagged("PrismaConnectionError"),
  Predicate.isTagged("PrismaTransactionConflictError"),
);

const PendingUpdatesSchema = Schema.Tuple(
  Schema.Struct({ count: Schema.Number, bytes: Schema.Number }),
);

interface PersistedUpdatesOptions {
  readonly storyId: string;
  readonly snapshotSeq: number;
}

const persistedUpdates = Effect.fn("collab.persistence.persistedUpdates")(function* ({
  storyId,
  snapshotSeq,
}: PersistedUpdatesOptions) {
  const db = yield* PrismaService;

  const snapshot = yield* db.storyDocSnapshot.findUnique({
    where: { storyId },
    select: { stateBase64: true },
  });
  const updates = yield* db.storyDocUpdate.findMany({
    where: { storyId, seq: { gt: snapshotSeq } },
    orderBy: { seq: "asc" },
    select: { updateBase64: true },
  });

  yield* Effect.annotateCurrentSpan({ storyId, snapshotSeq, updates: updates.length });

  return Array.appendAll(
    Option.toArray(Option.map(Option.fromNullable(snapshot), ({ stateBase64 }) => stateBase64)),
    Array.map(updates, ({ updateBase64 }) => updateBase64),
  );
});

const buildDoc = (encoded: ReadonlyArray<string>) =>
  Effect.sync(() => {
    const doc = new Y.Doc({ gc: true });

    doc.transact(
      () =>
        Array.forEach(encoded, (base64) =>
          Y.applyUpdate(doc, Either.getOrThrow(decodeUpdate(base64)), LOAD_ORIGIN),
        ),
      LOAD_ORIGIN,
    );

    return doc;
  });

interface LoadCoreOptions {
  readonly storyId: string;
}

export const loadCore = Effect.fn("collab.persistence.loadCore")(function* ({
  storyId,
}: LoadCoreOptions) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan({ storyId });

  const { updateSeq, snapshotSeq, appliedWrites } = yield* db.storyDoc
    .findUnique({
      where: { storyId },
      select: { updateSeq: true, snapshotSeq: true, appliedWrites: true },
    })
    .pipe(
      Effect.map(Option.fromNullable),
      Effect.flatMap(
        Option.match({
          onNone: () => Effect.fail(new StoryNotFoundError({ storyId })),
          onSome: Effect.succeed,
        }),
      ),
    );
  const ydoc = yield* persistedUpdates({ storyId, snapshotSeq }).pipe(Effect.flatMap(buildDoc));

  yield* Effect.annotateCurrentSpan({ seq: updateSeq, snapshotSeq });

  return { ydoc, updateSeq, snapshotSeq, writeMemo: decodeWriteMemo(appliedWrites) };
});

interface CompactOptions {
  readonly storyId: string;
  readonly token: number;
  readonly updateSeq: number;
  readonly snapshotSeq: number;
}

const compact = Effect.fn("collab.persistence.compact")(function* ({
  storyId,
  token,
  updateSeq,
  snapshotSeq,
}: CompactOptions) {
  const db = yield* PrismaService;

  const rows = yield* db.$queryRaw(
    Prisma.sql`SELECT count(*)::int AS "count", coalesce(sum(octet_length("updateBase64")), 0)::int AS "bytes" FROM "StoryDocUpdate" WHERE "storyId" = ${storyId} AND "seq" > ${snapshotSeq}`,
  );
  const [pending] = yield* Schema.decodeUnknown(PendingUpdatesSchema)(rows).pipe(Effect.orDie);

  yield* Effect.annotateCurrentSpan({ updates: pending.count, bytes: pending.bytes });

  if (
    pending.count <= STORY_COLLAB_COMPACT_UPDATE_COUNT &&
    pending.bytes <= STORY_COLLAB_COMPACT_UPDATE_BYTES
  ) {
    return false;
  }

  const stateBase64 = yield* Effect.acquireUseRelease(
    persistedUpdates({ storyId, snapshotSeq }).pipe(Effect.flatMap(buildDoc)),
    (doc) => Effect.sync(() => encodeState(doc)),
    (doc) => Effect.sync(() => doc.destroy()),
  );
  const snapshot = { seq: updateSeq, stateBase64, fenceToken: token };

  yield* db.storyDocSnapshot.upsert({
    where: { storyId },
    create: { storyId, ...snapshot },
    update: snapshot,
  });
  yield* db.storyDocUpdate.deleteMany({ where: { storyId, seq: { lte: updateSeq } } });

  return true;
});

const requestSearchSync = Effect.fn("collab.persistence.requestSearchSync")(function* (
  storyId: string,
) {
  const sink = yield* StoryEditSink;

  yield* sink.requestSearchSync(storyId).pipe(
    Effect.interruptible,
    Effect.timeout(SEARCH_SYNC_REQUEST_TIMEOUT),
    Effect.catchTag("TimeoutException", () =>
      Effect.logWarning("Requesting a story search sync after a flush timed out", { storyId }),
    ),
  );
});

export const flush = Effect.fn("collab.persistence.flush")(function* (options: FlushOptions) {
  const db = yield* PrismaService;

  const { storyId, token } = options;
  const coreUpdate = Array.match(options.coreUpdates, {
    onEmpty: () => Option.none<string>(),
    onNonEmpty: (updates) => Option.some(encodeUpdate(mergeUpdates(updates))),
  });
  const advanced = Option.isSome(coreUpdate);

  yield* Effect.annotateCurrentSpan({
    storyId,
    fenceToken: token,
    coreUpdates: options.coreUpdates.length,
    views: options.views.length,
    blockOrigins: options.blockOrigins.length,
    citations: options.citations.length,
    seal: options.seal,
  });

  const result = yield* fencedTransaction(
    { storyId, token },
    Effect.gen(function* () {
      const current = yield* db.storyDoc.findUniqueOrThrow({
        where: { storyId },
        select: {
          updateSeq: true,
          snapshotSeq: true,
          appliedWrites: true,
          story: { select: { organizationId: true } },
        },
      });
      const updateSeq = advanced ? current.updateSeq + 1 : current.updateSeq;
      const writeMemo = Array.match(options.appliedWrites, {
        onEmpty: () => ({}),
        onNonEmpty: (writes) => ({
          appliedWrites: appendWriteMemo({
            stored: current.appliedWrites,
            writes,
            coreSeq: updateSeq,
          }),
        }),
      });

      yield* Option.match(coreUpdate, {
        onNone: () => Effect.void,
        onSome: (updateBase64) =>
          db.storyDocUpdate.create({
            data: {
              storyId,
              seq: updateSeq,
              updateBase64,
              fenceToken: token,
              memberIds: Array.dedupe(options.memberIds),
              agentWriteIds: Array.dedupe(
                Array.map(options.appliedWrites, ({ writeId }) => writeId),
              ),
            },
          }),
      });
      yield* upsertViews({ storyId, token, coreSeq: updateSeq, views: options.views });
      yield* Option.match(options.gates, {
        onNone: () => Effect.void,
        onSome: (gates) => syncGates({ storyId, gates }),
      });

      const copiedOrigins = yield* applyBlockOrigins({ storyId, origins: options.blockOrigins });

      yield* syncCitations({
        storyId,
        organizationId: current.story.organizationId,
        changes: options.citations,
      });
      yield* Option.match(options.title, {
        onNone: () => Effect.void,
        onSome: (title) => mirrorTitle({ storyId, title }),
      });
      yield* stampState({
        storyId,
        docRevision: updateSeq,
        lastMemberEdit: options.lastMemberEdit,
      }).pipe(Effect.when(() => advanced || Option.isSome(options.lastMemberEdit)));

      const compacted = yield* Effect.if(advanced, {
        onTrue: () => compact({ storyId, token, updateSeq, snapshotSeq: current.snapshotSeq }),
        onFalse: () => Effect.succeed(false),
      });

      yield* db.storyDoc.update({
        where: { storyId },
        data: {
          updateSeq,
          snapshotSeq: compacted ? updateSeq : current.snapshotSeq,
          ...writeMemo,
          ...(options.seal ? { sealed: true, ownerReplicaKey: null } : {}),
        },
      });

      return { updateSeq, compacted, copiedOrigins };
    }),
  ).pipe(Effect.retry({ schedule: FLUSH_RETRY, while: isTransientDbFailure }));

  yield* Effect.annotateCurrentSpan({ seq: result.updateSeq, compacted: result.compacted });
  yield* requestSearchSync(storyId).pipe(
    Effect.when(() => advanced || Option.isSome(options.gates)),
  );

  return result;
});
