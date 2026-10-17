import type { ConversationType, ModelProvider, ReasoningEffort } from "@reintersect/database";
import type { RedisMutex } from "@reintersect/effect/services";
import type { AgentUIMessage } from "#exports/ai/index";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import {
  conversationTurnState,
  conversationTurnStateSelect,
  updateConversationState,
} from "@reintersect/database/turnState";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Clock, Effect, Option, Schema } from "effect";
import { GenerationScheduler } from "#services/generationScheduling";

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

interface LoadResumeCandidateOptions {
  readonly conversationId: string;
  readonly streamId: string;
}

export const loadResumeCandidate = Effect.fn("jobs.forceRelease.loadResumeCandidate")(function* ({
  conversationId,
  streamId,
}: LoadResumeCandidateOptions) {
  const db = yield* PrismaService;

  const conversation = yield* db.memberAgentConversation.findUnique({
    where: { id: conversationId },
    select: {
      ...conversationTurnStateSelect,
      conversationType: true,
      deletedAt: true,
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
    memberId:
      conversationTurnState(conversation).generationRequestedById ??
      reply.triggeredById ??
      conversation.memberId,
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

interface ResumeStuckGenerationOptions {
  readonly candidate: ResumeCandidate;
  readonly conversationId: string;
  readonly mutex: RedisMutex;
  readonly streamId: string;
}

export const resumeStuckGeneration = Effect.fn("jobs.forceRelease.resumeGeneration")(function* ({
  candidate,
  conversationId,
  mutex,
  streamId,
}: ResumeStuckGenerationOptions) {
  const redis = yield* RedisClientService;
  const generations = yield* GenerationScheduler;

  const resumedStreamId = createId();
  const unlockId = createId();
  const resumedAt = yield* Clock.currentTimeMillis;

  yield* Effect.gen(function* () {
    yield* markAssistantMessageResumed({ candidate, conversationId, resumedAt, streamId });
    yield* mutex.passLock(unlockId);
    yield* updateConversationState({
      conversationId,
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
        updateConversationState({
          conversationId,
          where: { ongoingStreamId: null },
          data: { generationRequestedAt: null },
        }).pipe(Effect.ignore),
        mutex.unlock.pipe(Effect.ignore),
        redis.synchronizedMutex(conversationId, { unlockId }).unlock.pipe(Effect.ignore),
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
});
