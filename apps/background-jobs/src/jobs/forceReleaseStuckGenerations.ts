import type { RedisMutex } from "@reintersect/effect/services";
import { PrismaService } from "@reintersect/database";
import { liveGenerationStateWhere, updateConversationState } from "@reintersect/database/turnState";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Array, Clock, Duration, Effect, Option, pipe } from "effect";
import { deleteStalePendingCompactions } from "#ai/compaction/index";
import { isGenerationAlive } from "#ai/generationHeartbeat";
import { scheduleRunAbandoned } from "#circleChat/status/runs";
import { reclaimStaleAgentTaskContinuations } from "#exports/services/agentTaskContinuations";
import { ForceReleaseStuckGenerationsDefinition } from "#jobDefinitions/forceReleaseStuckGenerations";
import { implementJob } from "#lib/jobs/index";
import { CodingRuntimeScheduling } from "#services/codingRuntimeScheduling";
import { clearHarnessCredentialRules } from "#services/harnessCredentialRules";
import { HarnessSessions } from "#services/harnessSessions";
import { loadResumeCandidate, resumeStuckGeneration } from "./stuckGenerationResume";
import {
  captureDeadTurnFailure,
  loadDeadTurn,
  warnSilentGenerations,
} from "./stuckGenerationSignals";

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

const streamIsDead = Effect.fn("jobs.forceRelease.streamIsDead")(function* ({
  conversationId,
  streamId,
  updatedAt,
  staleBefore,
}: StuckGenerationOptions & { readonly updatedAt: Date; readonly staleBefore: Date }) {
  if (updatedAt.getTime() < staleBefore.getTime()) return true;

  const alive = yield* isGenerationAlive({ chatId: conversationId, streamId }).pipe(
    Effect.tapErrorCause((cause) =>
      Effect.logWarning("Failed to read a generation heartbeat", cause).pipe(
        Effect.annotateLogs({ conversationId, streamId }),
      ),
    ),
    Effect.orElseSucceed(() => true),
  );

  return !alive;
});

const releaseStuckGeneration = Effect.fn("jobs.forceRelease.releaseGeneration")(function* ({
  conversationId,
  streamId,
}: StuckGenerationOptions) {
  const cleared = yield* updateConversationState({
    conversationId,
    where: { ongoingStreamId: streamId },
    data: { ongoingStreamId: null },
  });

  return cleared === 1;
});

const failStuckGeneration = Effect.fn("jobs.forceRelease.failGeneration")(function* (
  conversationId: string,
) {
  const pausedAt = new Date(yield* Clock.currentTimeMillis);

  const failed = yield* updateConversationState({
    conversationId,
    where: { ongoingStreamId: null },
    data: { hasError: true, queuePausedAt: pausedAt },
  });

  yield* scheduleRunAbandoned({ runId: conversationId, atMs: pausedAt.getTime() }).pipe(
    Effect.when(() => failed > 0),
  );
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

interface HeldConversationOptions extends StuckGenerationOptions {
  readonly mutex: RedisMutex;
}

const releaseClearedGeneration = Effect.fn("jobs.forceRelease.releaseCleared")(function* ({
  conversationId,
  mutex,
  streamId,
}: HeldConversationOptions) {
  const codingRuntimeScheduling = yield* CodingRuntimeScheduling;
  const harnessSessions = yield* HarnessSessions;

  yield* attemptCleanup(clearHarnessCredentialRules(conversationId), {
    conversationId,
    message: "Failed to clear the credential rules of a stuck generation",
  });
  yield* attemptCleanup(
    harnessSessions
      .revokeRecallToken(conversationId)
      .pipe(Effect.withSpan("jobs.forceRelease.revokeRecallToken")),
    { conversationId, message: "Failed to revoke the recall token of a stuck generation" },
  );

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

  const candidate = yield* attemptCleanup(loadResumeCandidate({ conversationId, streamId }), {
    conversationId,
    message: "Failed to load the partial reply of a stuck generation",
  }).pipe(Effect.map(Option.flatten));
  const resumed = yield* Option.match(candidate, {
    onNone: () => Effect.succeed(false),
    onSome: (value) =>
      attemptCleanup(resumeStuckGeneration({ candidate: value, conversationId, mutex, streamId }), {
        conversationId,
        message: "Failed to resume a stuck generation",
      }).pipe(Effect.map(Option.isSome)),
  });

  if (!resumed) {
    yield* attemptCleanup(failStuckGeneration(conversationId), {
      conversationId,
      message: "Failed to record the error card of a stuck generation",
    });
    yield* attemptCleanup(mutex.unlock, {
      conversationId,
      message: "Failed to release the conversation lock of a stuck generation",
    });
    yield* attemptCleanup(codingRuntimeScheduling.scheduleSandboxStop(conversationId), {
      conversationId,
      message: "Failed to schedule the coding sandbox stop of a stuck generation",
    });
    yield* attemptCleanup(codingRuntimeScheduling.scheduleContinuations(conversationId), {
      conversationId,
      message: "Failed to schedule the task continuations of a stuck generation",
    });
  }

  yield* Effect.logInfo("Force released a stuck generation").pipe(
    Effect.annotateLogs({
      conversationId,
      streamId,
      cleared: true,
      continuationClaimsReleased: Option.getOrElse(continuationClaims, () => 0),
      queuedClaimsReleased: Option.getOrElse(queuedClaims, () => 0),
      resumed,
    }),
  );
});

const forceReleaseStuckGeneration = Effect.fn("jobs.forceReleaseStuckGeneration")(function* ({
  conversationId,
  streamId,
}: StuckGenerationOptions) {
  const redis = yield* RedisClientService;

  const mutex = redis.synchronizedMutex(conversationId);
  const observed = yield* attemptCleanup(mutex.lease, {
    conversationId,
    message: "Failed to read the conversation lock of a stuck generation",
  }).pipe(Effect.map(Option.flatten));
  const deadTurn = yield* attemptCleanup(loadDeadTurn({ conversationId, streamId }), {
    conversationId,
    message: "Failed to load the turn details of a stuck generation",
  }).pipe(Effect.map(Option.flatten));
  const cleared = yield* attemptCleanup(releaseStuckGeneration({ conversationId, streamId }), {
    conversationId,
    message: "Failed to clear a stuck generation",
  });

  if (!Option.getOrElse(cleared, () => false)) {
    return yield* Effect.logInfo("Skipped a stuck generation that was already cleared").pipe(
      Effect.annotateLogs({ conversationId, streamId, cleared: false }),
    );
  }

  yield* Effect.transposeMapOption(deadTurn, captureDeadTurnFailure);

  yield* attemptCleanup(redis.synchronizedFiberInterrupt(streamId).interrupt, {
    conversationId,
    message: "Failed to interrupt a stuck generation",
  });

  const held = yield* attemptCleanup(
    Effect.exists(Option.toArray(observed), (lease) =>
      mutex.breakIfHeldBy(lease).pipe(Effect.map((outcome) => outcome === "held")),
    ),
    { conversationId, message: "Failed to break the conversation lock of a stuck generation" },
  ).pipe(Effect.map(Option.getOrElse(() => true)));
  const locked = yield* Effect.if(held, {
    onTrue: () => Effect.succeed(false),
    onFalse: () =>
      attemptCleanup(
        mutex.unsafeLock.pipe(
          Effect.as(true),
          Effect.catchTag("MutexLockAlreadyHeldError", () => Effect.succeed(false)),
        ),
        { conversationId, message: "Failed to take the conversation lock of a stuck generation" },
      ).pipe(Effect.map(Option.getOrElse(() => false))),
  });

  if (!locked) {
    return yield* Effect.logInfo("Left a stuck generation to the live run holding its lock").pipe(
      Effect.annotateLogs({ conversationId, streamId, cleared: true, resumed: false }),
    );
  }

  yield* releaseClearedGeneration({ conversationId, mutex, streamId });
});

export const ForceReleaseStuckGenerations = implementJob(ForceReleaseStuckGenerationsDefinition, {
  run: Effect.fn("jobs.forceReleaseStuckGenerations")(function* () {
    const db = yield* PrismaService;

    const staleBefore = new Date(
      (yield* Clock.currentTimeMillis) - Duration.toMillis(STUCK_GENERATION_THRESHOLD),
    );
    const ongoing = yield* db.memberAgentConversationState.findMany({
      where: liveGenerationStateWhere,
      select: { id: true, ongoingStreamId: true, updatedAt: true },
      orderBy: { updatedAt: "asc" },
      take: SWEEP_BATCH_SIZE,
    });

    const candidates = pipe(
      ongoing,
      Array.filterMap(({ id, ongoingStreamId, updatedAt }) =>
        Option.map(Option.fromNullable(ongoingStreamId), (streamId) => ({
          conversationId: id,
          streamId,
          updatedAt,
        })),
      ),
    );
    const dead = yield* Effect.filter(
      candidates,
      ({ conversationId, streamId, updatedAt }) =>
        streamIsDead({ conversationId, staleBefore, streamId, updatedAt }),
      { concurrency: 4 },
    );

    yield* Effect.forEach(
      dead,
      ({ conversationId, streamId }) => forceReleaseStuckGeneration({ conversationId, streamId }),
      { concurrency: 2, discard: true },
    );
    yield* warnSilentGenerations(Array.difference(candidates, dead));
  }),
});
