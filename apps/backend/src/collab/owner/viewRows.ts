import type { PrismaConnectionError, PrismaTransactionConflictError } from "@reintersect/database";
import type { PrismaError } from "@reintersect/database/effect";
import type { StoryReaderSignature } from "#collab/auth/access";
import type { OwnerStory, OwnerView } from "#collab/owner/state";
import type { EnsureViewOptions, OwnedStoryContext, ViewRow } from "#collab/owner/types";
import type { StoryFencedError } from "#collab/types";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { StoryGateSchema } from "@reintersect/effect/schema";
import { LENS_VERSION } from "@reintersect/story-doc";
import { Array, Clock, Deferred, Effect, Either, HashMap, Option, Ref, Schema } from "effect";
import * as Y from "yjs";
import { projectView } from "#collab/owner/state";
import { encodeUpdate, writeFragment } from "#collab/owner/yjs";
import {
  fencedTransaction,
  type StoryStoreTransactionError,
  UNEXPECTED_STORE_FAILURES,
} from "#collab/ownership/fence";
import { encodeStoryRoom } from "#collab/room";
import {
  StoryLeakRefusedError,
  StoryNotOwnerError,
  StoryOwnerUnavailableError,
} from "#collab/types";

interface StoredViewRow {
  readonly signatureHash: string;
  readonly gates: ReadonlyArray<string>;
  readonly epoch: number;
  readonly stateBase64: string | null;
  readonly base: unknown;
  readonly lensVersion: number;
}

export const viewRowOf = (row: StoredViewRow) => ({
  sigHash: row.signatureHash,
  gates: Schema.decodeUnknownSync(Schema.Array(StoryGateSchema))(row.gates),
  epoch: row.epoch,
  persisted: Option.flatMap(Option.fromNullable(row.stateBase64), (stateBase64) =>
    Option.map(Option.fromNullable(row.base), (base) => ({
      stateBase64,
      base,
      lensVersion: row.lensVersion,
    })),
  ),
});

interface FreshLineageOptions {
  readonly story: OwnerStory;
  readonly signature: StoryReaderSignature;
}

export const freshLineage = ({ story, signature }: FreshLineageOptions) =>
  Either.map(
    projectView({
      story,
      core: story.core,
      signature: { gates: new Set(signature.gates), sigHash: signature.sigHash },
    }),
    ({ doc: base }) => {
      const doc = new Y.Doc();

      writeFragment({ doc, node: base });

      const state = Y.encodeStateAsUpdate(doc);

      doc.destroy();

      return {
        state,
        base,
        stateBase64: encodeUpdate(state),
        coreSeq: story.coreSeq,
      };
    },
  );

export type FreshLineage = Either.Either.Right<ReturnType<typeof freshLineage>>;

export const heldLineage = (view: OwnerView) =>
  Option.map(view.heldBase, (base) => {
    const state = Y.encodeStateAsUpdate(view.ydoc);

    return { state, base, stateBase64: encodeUpdate(state), coreSeq: view.lastCoreSeq };
  });

export const persistedLineage = (fresh: FreshLineage) => ({
  stateBase64: fresh.stateBase64,
  base: fresh.base.toJSON(),
  lensVersion: LENS_VERSION,
});

interface AllocateViewRowOptions {
  readonly storyId: string;
  readonly token: number;
  readonly signature: StoryReaderSignature;
  readonly fresh: FreshLineage;
  readonly lastActiveAt: Date;
}

export const allocateViewRow = Effect.fn("collab.owner.allocateViewRow")(function* ({
  storyId,
  token,
  signature,
  fresh,
  lastActiveAt,
}: AllocateViewRowOptions) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan({ storyId, sigHash: signature.sigHash });

  return yield* fencedTransaction(
    { storyId, token },
    Effect.gen(function* () {
      const { nextViewEpoch } = yield* db.storyDoc.update({
        where: { storyId },
        data: { nextViewEpoch: { increment: 1 } },
        select: { nextViewEpoch: true },
      });
      const epoch = nextViewEpoch - 1;

      yield* db.storyView.create({
        data: {
          storyId,
          signatureHash: signature.sigHash,
          gates: Array.fromIterable(signature.gates),
          epoch,
          stateBase64: fresh.stateBase64,
          base: fresh.base.toJSON(),
          coreSeq: fresh.coreSeq,
          lensVersion: LENS_VERSION,
          fenceToken: token,
          lastActiveAt,
        },
      });

      return {
        sigHash: signature.sigHash,
        gates: signature.gates,
        epoch,
        persisted: Option.some(persistedLineage(fresh)),
      } satisfies ViewRow;
    }),
  );
});

interface BumpViewRowOptions {
  readonly storyId: string;
  readonly token: number;
  readonly sigHash: string;
  readonly fresh: Option.Option<FreshLineage>;
}

export const bumpViewRow = Effect.fn("collab.owner.bumpViewRow")(function* ({
  storyId,
  token,
  sigHash,
  fresh,
}: BumpViewRowOptions) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan({ storyId, sigHash });

  return yield* fencedTransaction(
    { storyId, token },
    Effect.gen(function* () {
      const { nextViewEpoch } = yield* db.storyDoc.update({
        where: { storyId },
        data: { nextViewEpoch: { increment: 1 } },
        select: { nextViewEpoch: true },
      });
      const epoch = nextViewEpoch - 1;

      yield* db.storyView.update({
        where: { storyId_signatureHash: { storyId, signatureHash: sigHash } },
        data: {
          epoch,
          fenceToken: token,
          ...Option.match(fresh, {
            onNone: () => ({ stateBase64: null, base: Prisma.DbNull, coreSeq: null }),
            onSome: (lineage) => ({
              stateBase64: lineage.stateBase64,
              base: lineage.base.toJSON(),
              coreSeq: lineage.coreSeq,
            }),
          }),
        },
      });

      return { epoch, persisted: Option.map(fresh, persistedLineage) };
    }),
  );
});

type OwnedRowFailure = StoryFencedError | StoryStoreTransactionError | PrismaError;

type StoreUnreachable =
  | StoryStoreTransactionError
  | PrismaConnectionError
  | PrismaTransactionConflictError;

export const ownedRowWrite = <A, R>(
  context: OwnedStoryContext,
  write: Effect.Effect<A, OwnedRowFailure, R>,
) => {
  const { storyId } = context;
  const unreachable = (error: StoreUnreachable) =>
    Effect.logWarning("A story owner couldn't reach its store", {
      storyId,
      cause: error._tag,
    }).pipe(
      Effect.zipRight(
        Effect.fail(new StoryOwnerUnavailableError({ storyId, reason: "unreachable" })),
      ),
    );

  return write.pipe(
    Effect.catchTags({
      ...UNEXPECTED_STORE_FAILURES,
      StoryFencedError: () =>
        Deferred.succeed(context.exit, "lost").pipe(
          Effect.zipRight(Effect.fail(new StoryNotOwnerError({ storyId }))),
        ),
      StoryStoreTransactionError: unreachable,
      PrismaConnectionError: unreachable,
      PrismaTransactionConflictError: unreachable,
    }),
  );
};

export const ensureView = Effect.fn("collab.owner.ensureView")(function* (
  context: OwnedStoryContext,
  { signature }: EnsureViewOptions,
) {
  const { storyId, token } = context;

  const lastActiveAt = new Date(yield* Clock.currentTimeMillis);
  const row = yield* context.viewLock.withPermits(1)(
    Effect.gen(function* () {
      const current = yield* Ref.get(context.ledger);
      const existing = HashMap.get(current.rows, signature.sigHash);

      if (Option.isSome(existing)) return existing.value;

      const fresh = yield* Either.match(freshLineage({ story: current.story, signature }), {
        onLeft: () => {
          const refused = new StoryLeakRefusedError({ storyId, sigHash: signature.sigHash });

          return Effect.logError("Refused to open a story view that would leak", refused).pipe(
            Effect.zipRight(Effect.fail(refused)),
          );
        },
        onRight: Effect.succeed,
      });
      const created = yield* ownedRowWrite(
        context,
        allocateViewRow({ storyId, token, signature, fresh, lastActiveAt }),
      );

      yield* Ref.update(context.ledger, (ledger) => ({
        ...ledger,
        rows: HashMap.set(ledger.rows, created.sigHash, created),
      }));

      return created;
    }),
  );

  yield* Effect.annotateCurrentSpan({ storyId, sigHash: row.sigHash, epoch: row.epoch });

  return {
    room: encodeStoryRoom({ storyId, sigHash: row.sigHash, epoch: row.epoch }),
    epoch: row.epoch,
  };
});
