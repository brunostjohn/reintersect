import { PrismaService } from "@reintersect/database";
import { RedisClientService } from "@reintersect/effect/services";
import { Array, Clock, Duration, Effect, Option, pipe, Schema } from "effect";
import { deleteStalePendingCompactions } from "#ai/compaction/index";
import { reclaimStaleAgentTaskContinuations } from "#exports/services/agentTaskContinuations";
import { createJob } from "#lib/jobs/index";
import { CodingRuntimeScheduling } from "#services/codingRuntimeScheduling";

const SWEEP_BATCH_SIZE = 100;
const STUCK_GENERATION_THRESHOLD = Duration.hours(6);

interface StuckGenerationOptions {
  readonly conversationId: string;
  readonly streamId: string;
}

interface CleanupStepOptions {
  readonly conversationId: string;
  readonly message: string;
}

const attemptCleanup = <A, E, R>(
  step: Effect.Effect<A, E, R>,
  { conversationId, message }: CleanupStepOptions,
) =>
  step.pipe(
    Effect.tapErrorCause((cause) =>
      Effect.logWarning(message, cause).pipe(Effect.annotateLogs({ conversationId })),
    ),
    Effect.option,
  );

const clearStuckGeneration = Effect.fn("jobs.forceRelease.clearGeneration")(function* ({
  conversationId,
  streamId,
}: StuckGenerationOptions) {
  const db = yield* PrismaService;

  const pausedAt = new Date(yield* Clock.currentTimeMillis);
  const cleared = yield* db.memberAgentConversation.updateMany({
    where: { id: conversationId, ongoingStreamId: streamId },
    data: {
      ongoingStreamId: null,
      generationRequestedAt: null,
      hasError: true,
      queuePausedAt: pausedAt,
    },
  });

  return cleared.count === 1;
});

const releaseQueuedMessageClaims = Effect.fn("jobs.forceRelease.releaseQueueClaims")(function* (
  conversationId: string,
) {
  const db = yield* PrismaService;

  const released = yield* db.memberAgentConversationQueuedMessage.updateMany({
    where: { conversationId, status: "Claimed" },
    data: { status: "Pending", claimId: null, claimedAt: null },
  });

  return released.count;
});

const releaseContinuationClaims = Effect.fn("jobs.forceRelease.releaseContinuationClaims")(
  function* (conversationId: string) {
    const now = yield* Clock.currentTimeMillis;

    return yield* reclaimStaleAgentTaskContinuations({
      conversationId,
      before: new Date(now),
    });
  },
);

const releaseClearedGeneration = Effect.fn("jobs.forceRelease.releaseCleared")(function* ({
  conversationId,
  streamId,
}: StuckGenerationOptions) {
  const redis = yield* RedisClientService;
  const codingRuntimeScheduling = yield* CodingRuntimeScheduling;

  yield* attemptCleanup(redis.synchronizedFiberInterrupt(streamId).interrupt, {
    conversationId,
    message: "Failed to interrupt a stuck generation",
  });
  yield* attemptCleanup(redis.synchronizedMutex(conversationId).forceRelease, {
    conversationId,
    message: "Failed to force release a stuck conversation mutex",
  });

  const queuedClaims = yield* attemptCleanup(releaseQueuedMessageClaims(conversationId), {
    conversationId,
    message: "Failed to release the queued message claims of a stuck generation",
  });
  const continuationClaims = yield* attemptCleanup(releaseContinuationClaims(conversationId), {
    conversationId,
    message: "Failed to release the coding continuation claims of a stuck generation",
  });

  yield* attemptCleanup(deleteStalePendingCompactions(conversationId), {
    conversationId,
    message: "Failed to delete the orphaned compactions of a stuck generation",
  });
  yield* attemptCleanup(codingRuntimeScheduling.scheduleSandboxStop(conversationId), {
    conversationId,
    message: "Failed to schedule the coding sandbox stop of a stuck generation",
  });
  yield* attemptCleanup(codingRuntimeScheduling.scheduleContinuations(conversationId), {
    conversationId,
    message: "Failed to schedule the task continuations of a stuck generation",
  });

  yield* Effect.logInfo("Force released a stuck generation").pipe(
    Effect.annotateLogs({
      conversationId,
      streamId,
      cleared: true,
      queuedClaimsReleased: Option.getOrElse(queuedClaims, () => 0),
      continuationClaimsReleased: Option.getOrElse(continuationClaims, () => 0),
    }),
  );
});

const forceReleaseStuckGeneration = Effect.fn("jobs.forceReleaseStuckGeneration")(function* ({
  conversationId,
  streamId,
}: StuckGenerationOptions) {
  const cleared = yield* attemptCleanup(clearStuckGeneration({ conversationId, streamId }), {
    conversationId,
    message: "Failed to clear a stuck generation",
  });

  yield* Effect.if(
    Option.getOrElse(cleared, () => false),
    {
      onFalse: () =>
        Effect.logInfo("Skipped a stuck generation that was already cleared").pipe(
          Effect.annotateLogs({ conversationId, streamId, cleared: false }),
        ),
      onTrue: () => releaseClearedGeneration({ conversationId, streamId }),
    },
  );
});

export const ForceReleaseStuckGenerations = createJob({
  id: "force-release-stuck-generations",
  payload: Schema.Struct({}),
  run: Effect.fn("jobs.forceReleaseStuckGenerations")(function* () {
    const db = yield* PrismaService;

    const stuckGenerationCutoff = new Date(
      (yield* Clock.currentTimeMillis) - Duration.toMillis(STUCK_GENERATION_THRESHOLD),
    );
    const stuck = yield* db.memberAgentConversation.findMany({
      where: {
        ongoingStreamId: { not: null },
        updatedAt: { lt: stuckGenerationCutoff },
        deletedAt: null,
      },
      select: { id: true, ongoingStreamId: true },
      orderBy: { updatedAt: "asc" },
      take: SWEEP_BATCH_SIZE,
    });

    yield* Effect.forEach(
      pipe(
        stuck,
        Array.filterMap(({ id, ongoingStreamId }) =>
          Option.map(Option.fromNullable(ongoingStreamId), (streamId) => ({
            conversationId: id,
            streamId,
          })),
        ),
      ),
      forceReleaseStuckGeneration,
      { concurrency: 2, discard: true },
    );
  }),
});
