import type { ConversationType, ModelProvider, ReasoningEffort } from "@reintersect/database";
import type { BackgroundJobs } from "#exports/services/backgroundJobs";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import {
  conversationTurnState,
  conversationTurnStateSelect,
  updateConversationState,
} from "@reintersect/database/turnState";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Array, Clock, Duration, Effect, Option } from "effect";
import {
  CANCELLABLE_CONTINUATION_STATES,
  claimAgentTaskContinuations,
  parkAgentTaskContinuations,
  reclaimStaleAgentTaskContinuations,
  releaseAgentTaskContinuations,
} from "#exports/services/agentTaskContinuations";
import { AGENT_WRITES_PAUSED_KEY } from "#services/agentWriteGate";

export const STALE_CONTINUATION_CLAIM_TIMEOUT = Duration.minutes(10);

interface ContinuationMember {
  readonly id: string;
  readonly deactivated: boolean;
  readonly organizationId: string;
}

const continuationModelReady = (conversation: {
  readonly modelProvider: string | null;
  readonly modelId: string | null;
}): conversation is { readonly modelProvider: string; readonly modelId: string } =>
  conversation.modelProvider !== null && conversation.modelId !== null;

const continuationAllowed = (
  conversation: { readonly deletedAt: Date | null; readonly organizationId: string },
  member: ContinuationMember | null,
) =>
  conversation.deletedAt === null &&
  member !== null &&
  !member.deactivated &&
  member.organizationId === conversation.organizationId;

interface ReadyContinuationConversation {
  readonly id: string;
  readonly conversationType: ConversationType;
  readonly modelProvider: ModelProvider;
  readonly modelId: string;
  readonly reasoningEffort: ReasoningEffort | null;
}

interface ClaimContinuationGenerationOptions {
  readonly conversation: ReadyContinuationConversation;
  readonly initiatingMemberId: string;
  readonly redis: RedisClientService;
  readonly schedule: BackgroundJobs;
}

const claimContinuationGeneration = Effect.fn("codingRuntime.claimContinuationGeneration")(
  function* ({
    conversation,
    initiatingMemberId,
    redis,
    schedule,
  }: ClaimContinuationGenerationOptions) {
    const conversationId = conversation.id;
    const streamId = createId();
    const unlockId = createId();
    const mutex = redis.synchronizedMutex(conversationId);
    const locked = yield* mutex.unsafeLock.pipe(
      Effect.as(true),
      Effect.catchTag("MutexLockAlreadyHeldError", () => Effect.succeed(false)),
    );

    if (!locked) return;

    const claimed = yield* claimAgentTaskContinuations({ conversationId, claimId: streamId });

    if (claimed.length === 0) {
      yield* mutex.unlock.pipe(Effect.ignore);

      return;
    }

    const taskIds = claimed.map(({ id }) => id);

    yield* mutex.passLock(unlockId).pipe(Effect.onError(() => mutex.unlock.pipe(Effect.ignore)));

    const generationRequestedAt = new Date(yield* Clock.currentTimeMillis);
    yield* updateConversationState({
      conversationId,
      data: { generationRequestedAt, generationRequestedById: initiatingMemberId },
    });
    yield* schedule("run-generation", {
      idempotencyKey: `task-continuation-${conversationId}-${streamId}`,
      payload: {
        memberId: initiatingMemberId,
        continuationTaskIds: taskIds,
        continuationRequestedAt: generationRequestedAt,
        chatId: conversationId,
        conversationType: conversation.conversationType,
        modelProvider: conversation.modelProvider,
        modelId: conversation.modelId,
        streamId,
        reasoningEffort: conversation.reasoningEffort ?? undefined,
        unlockId,
      },
    }).pipe(
      Effect.onError(() =>
        Effect.all([
          releaseAgentTaskContinuations({ taskIds, claimId: streamId }).pipe(Effect.ignore),
          redis.synchronizedMutex(conversationId, { unlockId }).unlock.pipe(Effect.ignore),
        ]),
      ),
    );
  },
);

export const makeScheduleContinuations = (schedule: BackgroundJobs) =>
  Effect.fn("codingRuntime.scheduleContinuations")(function* (conversationId: string) {
    const db = yield* PrismaService;
    const redisOption = yield* Effect.serviceOption(RedisClientService);

    if (Option.isNone(redisOption)) return;

    const redis = redisOption.value;

    if ((yield* redis.get(AGENT_WRITES_PAUSED_KEY)) !== null) return;

    const conversation = yield* db.memberAgentConversation.findUnique({
      where: { id: conversationId },
      select: {
        id: true,
        organizationId: true,
        conversationType: true,
        modelProvider: true,
        modelId: true,
        reasoningEffort: true,
        deletedAt: true,
        ...conversationTurnStateSelect,
      },
    });

    if (conversation === null || !continuationModelReady(conversation)) return;

    if (conversation.deletedAt !== null) {
      yield* parkAgentTaskContinuations(conversationId);

      return;
    }

    if (conversationTurnState(conversation).queuePausedAt !== null) {
      yield* Effect.annotateCurrentSpan("chat.continuations_paused", true);

      return;
    }

    const staleClaimCutoff = new Date(
      (yield* Clock.currentTimeMillis) - Duration.toMillis(STALE_CONTINUATION_CLAIM_TIMEOUT),
    );
    yield* reclaimStaleAgentTaskContinuations({ conversationId, before: staleClaimCutoff });

    const pending = yield* db.memberAgentConversationTask.findMany({
      where: { conversationId, continuationState: "Pending" },
      include: { initiatedByMember: true },
      orderBy: { finishedAt: "asc" },
    });
    const [blocked, allowed] = Array.partition(pending, (task) =>
      continuationAllowed(conversation, task.initiatedByMember),
    );
    const blockedIds = Array.map(blocked, ({ id }) => id);

    yield* db.memberAgentConversationTask
      .updateMany({
        where: {
          id: { in: blockedIds },
          continuationState: { in: CANCELLABLE_CONTINUATION_STATES },
        },
        data: { continuationState: "Disabled" },
      })
      .pipe(Effect.when(() => blockedIds.length > 0));

    const initiator = Array.head(allowed).pipe(
      Option.flatMapNullable(({ initiatedByMember }) => initiatedByMember),
    );

    yield* Option.match(initiator, {
      onNone: () => Effect.void,
      onSome: ({ id }) =>
        claimContinuationGeneration({
          conversation,
          initiatingMemberId: id,
          redis,
          schedule,
        }),
    });
  });
