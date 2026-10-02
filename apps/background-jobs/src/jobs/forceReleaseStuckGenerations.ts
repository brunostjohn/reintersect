import type { ConversationType, ModelProvider, ReasoningEffort } from "@reintersect/database";
import type { AgentUIMessage } from "#exports/ai/index";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { RedisClientService } from "@reintersect/effect/services";
import { Array, Clock, Duration, Effect, Option, pipe, Schema } from "effect";
import { deleteStalePendingCompactions } from "#ai/compaction/index";
import { isGenerationAlive } from "#ai/generationHeartbeat";
import { reclaimStaleAgentTaskContinuations } from "#exports/services/agentTaskContinuations";
import { createJob } from "#lib/jobs/index";
import { CodingRuntimeScheduling } from "#services/codingRuntimeScheduling";
import { GenerationScheduler } from "#services/generationScheduling";
import { clearHarnessCredentialRules } from "#services/harnessCredentialRules";
import { HarnessSessions } from "#services/harnessSessions";

const SWEEP_BATCH_SIZE = 100;
const STUCK_GENERATION_THRESHOLD = Duration.hours(6);

const ResumeMetadata = Schema.Struct({
  metadata: Schema.optional(
    Schema.Struct({
      recovery: Schema.optional(Schema.Struct({ resumedFromStreamId: Schema.String })),
      timing: Schema.optional(Schema.Struct({ finishedAt: Schema.optional(Schema.Number) })),
      traceId: Schema.optional(Schema.String),
    }),
  ),
});

const decodeResumeMetadata = Schema.decodeUnknownOption(ResumeMetadata);

interface StuckGenerationOptions {
  readonly conversationId: string;
  readonly streamId: string;
}

interface CleanupStepOptions {
  readonly conversationId: string;
  readonly message: string;
}

interface ResumeCandidate {
  readonly assistantMessageId: string;
  readonly conversationType: ConversationType;
  readonly persistedParts: number;
  readonly memberId: string;
  readonly message: AgentUIMessage;
  readonly modelId: string;
  readonly modelProvider: ModelProvider;
  readonly reasoningEffort: ReasoningEffort | undefined;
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
  const db = yield* PrismaService;

  const cleared = yield* db.memberAgentConversation.updateMany({
    where: { id: conversationId, ongoingStreamId: streamId },
    data: { ongoingStreamId: null, generationRequestedAt: null },
  });

  return cleared.count === 1;
});

const failStuckGeneration = Effect.fn("jobs.forceRelease.failGeneration")(function* (
  conversationId: string,
) {
  const db = yield* PrismaService;

  const pausedAt = new Date(yield* Clock.currentTimeMillis);

  yield* db.memberAgentConversation.updateMany({
    where: { id: conversationId, ongoingStreamId: null },
    data: { hasError: true, queuePausedAt: pausedAt },
  });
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

const loadResumeCandidate = Effect.fn("jobs.forceRelease.loadResumeCandidate")(function* ({
  conversationId,
  streamId,
}: StuckGenerationOptions) {
  const db = yield* PrismaService;

  const conversation = yield* db.memberAgentConversation.findUnique({
    where: { id: conversationId },
    select: {
      conversationType: true,
      deletedAt: true,
      generationRequestedById: true,
      memberId: true,
      modelId: true,
      modelProvider: true,
      reasoningEffort: true,
    },
  });

  if (conversation === null || conversation.deletedAt !== null) {
    return Option.none<ResumeCandidate>();
  }

  const latest = yield* db.memberAgentConversationEvent.findFirst({
    where: { conversationId, parentId: null },
    orderBy: [{ sortPath: "desc" }, { id: "desc" }],
    select: {
      assistantMessage: {
        select: {
          id: true,
          message: true,
          persistedParts: true,
          modelId: true,
          modelProvider: true,
          reasoningEffort: true,
          triggeredById: true,
        },
      },
    },
  });
  const reply = latest?.assistantMessage ?? null;

  if (reply === null) return Option.none<ResumeCandidate>();

  const marks = decodeResumeMetadata(reply.message);
  const resumable = Option.match(marks, {
    onNone: () => false,
    onSome: ({ metadata }) =>
      metadata?.recovery === undefined &&
      metadata?.timing?.finishedAt === undefined &&
      (metadata?.traceId === undefined || metadata.traceId === streamId),
  });

  if (!resumable) return Option.none<ResumeCandidate>();

  const modelId = reply.modelId ?? conversation.modelId;
  const modelProvider = reply.modelProvider ?? conversation.modelProvider;

  if (modelId === null || modelProvider === null) return Option.none<ResumeCandidate>();

  return Option.some<ResumeCandidate>({
    assistantMessageId: reply.id,
    conversationType: conversation.conversationType,
    persistedParts: reply.persistedParts,
    memberId: conversation.generationRequestedById ?? reply.triggeredById ?? conversation.memberId,
    message: reply.message as AgentUIMessage,
    modelId,
    modelProvider,
    reasoningEffort: reply.reasoningEffort ?? conversation.reasoningEffort ?? undefined,
  });
});

interface MarkResumedOptions {
  readonly candidate: ResumeCandidate;
  readonly conversationId: string;
  readonly resumedAt: number;
  readonly streamId: string;
}

const markAssistantMessageResumed = Effect.fn("jobs.forceRelease.markResumed")(function* ({
  candidate,
  conversationId,
  resumedAt,
  streamId,
}: MarkResumedOptions) {
  const db = yield* PrismaService;

  yield* db.memberAgentConversationAssistantMessage.update({
    select: { id: true },
    where: { id: candidate.assistantMessageId, conversationId },
    data: {
      message: {
        ...candidate.message,
        metadata: {
          ...candidate.message.metadata,
          recovery: { resumedFromStreamId: streamId, at: resumedAt },
        },
      },
    },
  });
});

interface ResumeStuckGenerationOptions extends StuckGenerationOptions {
  readonly candidate: ResumeCandidate;
}

const resumeStuckGeneration = Effect.fn("jobs.forceRelease.resumeGeneration")(function* ({
  candidate,
  conversationId,
  streamId,
}: ResumeStuckGenerationOptions) {
  const db = yield* PrismaService;
  const redis = yield* RedisClientService;
  const generations = yield* GenerationScheduler;

  const mutex = redis.synchronizedMutex(conversationId);
  const locked = yield* mutex.unsafeLock.pipe(
    Effect.as(true),
    Effect.catchTag("MutexLockAlreadyHeldError", () => Effect.succeed(false)),
  );

  if (!locked) return false;

  const resumedStreamId = createId();
  const unlockId = createId();
  const resumedAt = yield* Clock.currentTimeMillis;

  yield* Effect.gen(function* () {
    yield* markAssistantMessageResumed({ candidate, conversationId, resumedAt, streamId });
    yield* mutex.passLock(unlockId);
    yield* db.memberAgentConversation.update({
      select: { id: true },
      where: { id: conversationId },
      data: {
        generationRequestedAt: new Date(resumedAt),
        generationRequestedById: candidate.memberId,
        hasError: false,
      },
    });
    yield* generations.resumeGeneration({
      chatId: conversationId,
      conversationType: candidate.conversationType,
      ...(candidate.persistedParts === 0
        ? { assistantMessageId: candidate.assistantMessageId }
        : {}),
      memberId: candidate.memberId,
      modelId: candidate.modelId,
      modelProvider: candidate.modelProvider,
      reasoningEffort: candidate.reasoningEffort,
      streamId: resumedStreamId,
      unlockId,
    });
  }).pipe(
    Effect.onError(() =>
      Effect.all([
        db.memberAgentConversation
          .updateMany({
            where: { id: conversationId, ongoingStreamId: null },
            data: { generationRequestedAt: null },
          })
          .pipe(Effect.ignore),
        mutex.forceRelease.pipe(Effect.ignore),
      ]),
    ),
  );

  yield* Effect.logInfo("Resumed a generation the worker never finished").pipe(
    Effect.annotateLogs({
      assistantMessageId: candidate.assistantMessageId,
      conversationId,
      resumedFromStreamId: streamId,
      streamId: resumedStreamId,
    }),
  );

  return true;
});

const releaseClearedGeneration = Effect.fn("jobs.forceRelease.releaseCleared")(function* ({
  conversationId,
  streamId,
}: StuckGenerationOptions) {
  const redis = yield* RedisClientService;
  const codingRuntimeScheduling = yield* CodingRuntimeScheduling;
  const harnessSessions = yield* HarnessSessions;

  yield* attemptCleanup(redis.synchronizedFiberInterrupt(streamId).interrupt, {
    conversationId,
    message: "Failed to interrupt a stuck generation",
  });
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

  const candidate = yield* attemptCleanup(loadResumeCandidate({ conversationId, streamId }), {
    conversationId,
    message: "Failed to load the partial reply of a stuck generation",
  }).pipe(Effect.map(Option.flatten));
  const resumed = yield* Option.match(candidate, {
    onNone: () => Effect.succeed(false),
    onSome: (value) =>
      attemptCleanup(resumeStuckGeneration({ candidate: value, conversationId, streamId }), {
        conversationId,
        message: "Failed to resume a stuck generation",
      }).pipe(Effect.map(Option.getOrElse(() => false))),
  });

  if (!resumed) {
    yield* attemptCleanup(failStuckGeneration(conversationId), {
      conversationId,
      message: "Failed to record the error card of a stuck generation",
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
  const cleared = yield* attemptCleanup(releaseStuckGeneration({ conversationId, streamId }), {
    conversationId,
    message: "Failed to clear a stuck generation",
  });

  if (!Option.getOrElse(cleared, () => false)) {
    return yield* Effect.logInfo("Skipped a stuck generation that was already cleared").pipe(
      Effect.annotateLogs({ conversationId, streamId, cleared: false }),
    );
  }

  yield* releaseClearedGeneration({ conversationId, streamId });
});

export const ForceReleaseStuckGenerations = createJob({
  id: "force-release-stuck-generations",
  payload: Schema.Struct({}),
  run: Effect.fn("jobs.forceReleaseStuckGenerations")(function* () {
    const db = yield* PrismaService;

    const staleBefore = new Date(
      (yield* Clock.currentTimeMillis) - Duration.toMillis(STUCK_GENERATION_THRESHOLD),
    );
    const ongoing = yield* db.memberAgentConversation.findMany({
      where: { ongoingStreamId: { not: null }, deletedAt: null },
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
  }),
});
