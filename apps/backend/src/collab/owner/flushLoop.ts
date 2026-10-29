import type { FlushSnapshot, WalCovered } from "#collab/owner/ledger";
import type { OwnedStoryContext, WalCoverage, WalCoveredThrough } from "#collab/owner/types";
import {
  Array,
  Clock,
  Deferred,
  Effect,
  Either,
  HashMap,
  Option,
  Predicate,
  Ref,
  Schedule,
} from "effect";
import { publishStoryAccessChange } from "#collab/auth/publish";
import { STORY_COLLAB_FLUSH_INTERVAL } from "#collab/config";
import { takeClosedEditSessions } from "#collab/owner/editLoop";
import { recordEditSessions } from "#collab/owner/editSink";
import {
  commitFlush,
  restoreBuffer,
  takeFlushSnapshot,
  withWalCovered,
} from "#collab/owner/ledger";
import { settleCopiedOrigins } from "#collab/owner/originPatches";
import { runOwnerPass } from "#collab/owner/passLoop";
import { flush } from "#collab/owner/persistence";
import { snapshotCovers, trimCoveredWal } from "#collab/owner/wal";
import { abandonWrites, settlePersisted } from "#collab/owner/writes";
import { StoryNotOwnerError, StoryOwnerUnavailableError } from "#collab/types";

interface FlushOwnedStoryOptions {
  readonly seal: boolean;
}

interface TrimCoveredOptions {
  readonly storyId: string;
  readonly coverage: ReadonlyArray<WalCoverage>;
  readonly wal: WalCoveredThrough;
}

const trimCovered = ({ storyId, coverage, wal }: TrimCoveredOptions) =>
  Effect.forEach(coverage, ({ room, snapshot }) =>
    trimCoveredWal({ room, after: HashMap.get(wal, room), covers: snapshotCovers(snapshot) }).pipe(
      Effect.map(Option.map((through) => ({ room, through }))),
      Effect.catchTag("RedisError", () =>
        Effect.logWarning("Couldn't trim a story write-ahead log", { storyId }).pipe(
          Effect.as(Option.none<WalCovered>()),
        ),
      ),
    ),
  ).pipe(Effect.map((trimmed) => Array.getSomes(trimmed)));

const flushFailed = (
  context: OwnedStoryContext,
  snapshot: FlushSnapshot,
  error: { readonly _tag: string },
) =>
  Predicate.isTagged(error, "StoryFencedError")
    ? abandonWrites(
        context.storyId,
        Array.map(snapshot.buffer.settled, ({ ticket }) => ticket),
      ).pipe(
        Effect.zipRight(Deferred.succeed(context.exit, "lost")),
        Effect.zipRight(Effect.fail(new StoryNotOwnerError({ storyId: context.storyId }))),
      )
    : Ref.update(context.ledger, (ledger) => restoreBuffer(ledger, snapshot)).pipe(
        Effect.zipRight(
          Effect.logWarning("Couldn't flush a story; keeping its changes for the next flush", {
            storyId: context.storyId,
            cause: error._tag,
          }),
        ),
        Effect.zipRight(
          Effect.fail(
            new StoryOwnerUnavailableError({ storyId: context.storyId, reason: "unreachable" }),
          ),
        ),
      );

const persistSnapshot = Effect.fn("collab.owner.persistSnapshot")(function* (
  context: OwnedStoryContext,
  snapshot: FlushSnapshot,
) {
  const { storyId, token } = context;
  const { buffer } = snapshot;

  const outcome = yield* Effect.either(
    flush({
      storyId,
      token,
      coreUpdates: buffer.coreUpdates,
      memberIds: buffer.memberIds,
      appliedWrites: buffer.appliedWrites,
      views: snapshot.views,
      gates: snapshot.gates,
      blockOrigins: buffer.blockOrigins,
      citations: snapshot.citations,
      title: snapshot.title,
      lastMemberEdit: buffer.lastMemberEdit,
      seal: snapshot.seal,
    }),
  );

  if (Either.isLeft(outcome)) return yield* flushFailed(context, snapshot, outcome.left);

  const { updateSeq, copiedOrigins } = outcome.right;
  const wal = yield* Ref.modify(context.ledger, (ledger) => {
    const committed = commitFlush(ledger, { snapshot, updateSeq });

    return [
      committed.flushed.wal,
      { ...committed, origins: settleCopiedOrigins(committed.origins, copiedOrigins) },
    ] as const;
  });

  yield* settlePersisted({ settled: buffer.settled, coreSeq: updateSeq });

  const covered = yield* trimCovered({ storyId, coverage: snapshot.coverage, wal });

  yield* Ref.update(context.ledger, (ledger) => withWalCovered(ledger, covered));
  yield* publishStoryAccessChange({ _tag: "story", storyId }).pipe(
    Effect.when(() => Option.isSome(snapshot.gates)),
  );
});

export const flushOwnedStory = Effect.fn("collab.owner.flush")(
  function* (context: OwnedStoryContext, { seal }: FlushOwnedStoryOptions) {
    const now = new Date(yield* Clock.currentTimeMillis);

    yield* Effect.annotateCurrentSpan({ storyId: context.storyId, seal });

    const snapshot = yield* Ref.modify(context.ledger, (ledger) =>
      takeFlushSnapshot(ledger, { now, seal }),
    );

    yield* Option.match(snapshot, {
      onNone: () => Effect.void,
      onSome: (taken) => persistSnapshot(context, taken),
    });
  },
  (effect, context) => context.flushLock.withPermits(1)(Effect.uninterruptible(effect)),
);

export const flushLoop = (context: OwnedStoryContext) =>
  flushOwnedStory(context, { seal: false }).pipe(
    Effect.catchTag("StoryOwnerUnavailableError", () => Effect.void),
    Effect.repeat(Schedule.spaced(STORY_COLLAB_FLUSH_INTERVAL)),
    Effect.catchTag("StoryNotOwnerError", () => Effect.void),
  );

export const sealOwnedStory = Effect.fn("collab.owner.seal")(function* (
  context: OwnedStoryContext,
) {
  yield* runOwnerPass(context);

  const sessions = yield* takeClosedEditSessions(context, { all: true });

  yield* flushOwnedStory(context, { seal: true }).pipe(
    Effect.ensuring(recordEditSessions({ storyId: context.storyId, sessions })),
  );
});
