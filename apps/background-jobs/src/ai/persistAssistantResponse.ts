import type { ReasoningEffort } from "@reintersect/effect/schema";
import type { AgentUIMessage } from "#exports/ai/index";
import { type ModelProvider, PrismaService } from "@reintersect/database";
import { clampSortPath, createUlid } from "@reintersect/database/ulid";
import { Clock, Effect, Option, pipe } from "effect";
import { endedInFailure } from "./agentError";
import { settleMessageTiming } from "./settleMessageTiming";
import { settleStreamingParts } from "./settleStreamingParts";
import { withTraceId } from "./traceMetadata";
import { refreshConversationCounts } from "./upsertChatAndGetMessages";

const PERSISTENCE_TRANSACTION_TIMEOUT_MS = 15_000;

export interface PersistAssistantResponseOptions {
  chatId: string;
  streamId: string;
  memberId: string;
  modelProvider: ModelProvider;
  modelId: string;
  reasoningEffort?: ReasoningEffort;
  responseMessage: AgentUIMessage;
}

export const placeholderAssistantMessage = (assistantMessageId: string, startedAt: number) =>
  ({
    id: assistantMessageId,
    role: "assistant" as const,
    parts: [{ type: "step-start" as const, startedAt }],
    metadata: { timing: { startedAt, steps: [] } },
  }) as AgentUIMessage;

export interface InsertAssistantPlaceholderOptions {
  chatId: string;
  assistantMessageId: string;
  startedAt: number;
  triggeredById: string;
  modelProvider: ModelProvider;
  modelId: string;
  reasoningEffort?: ReasoningEffort;
  afterSortPath?: string;
}

export const insertAssistantPlaceholder = Effect.fn("ai.insertAssistantPlaceholder")(function* ({
  chatId,
  assistantMessageId,
  startedAt,
  triggeredById,
  modelProvider,
  modelId,
  reasoningEffort,
  afterSortPath,
}: InsertAssistantPlaceholderOptions) {
  const db = yield* PrismaService;

  yield* db.memberAgentConversationAssistantMessage.upsert({
    select: { id: true },
    where: { id: assistantMessageId, conversationId: chatId },
    create: {
      id: assistantMessageId,
      conversationId: chatId,
      triggeredById,
      message: placeholderAssistantMessage(assistantMessageId, startedAt),
      modelProvider,
      modelId,
      reasoningEffort,
    },
    update: {},
  });

  const lastEvent = yield* db.memberAgentConversationEvent.findFirst({
    where: { conversationId: chatId },
    orderBy: { sortPath: "desc" },
    select: { sortPath: true },
  });
  const lastSortPath = lastEvent?.sortPath ?? null;
  const precedingSortPath = pipe(
    Option.fromNullable(afterSortPath),
    Option.map((candidate) => clampSortPath({ candidate, lastSortPath, nowMs: startedAt })),
    Option.getOrElse(() => lastSortPath),
  );
  const eventId = clampSortPath({
    candidate: createUlid(startedAt),
    lastSortPath: precedingSortPath,
    nowMs: startedAt,
  });

  yield* db.memberAgentConversationEvent.upsert({
    select: { id: true },
    where: { assistantMessageId, conversationId: chatId },
    create: {
      id: eventId,
      conversationId: chatId,
      sortPath: eventId,
      assistantMessageId,
    },
    update: {},
  });
});

interface UpsertAssistantMessageRowOptions {
  chatId: string;
  message: AgentUIMessage;
  memberId: string;
  modelProvider: ModelProvider;
  modelId: string;
  reasoningEffort?: ReasoningEffort;
}

const upsertAssistantMessageRow = Effect.fn("ai.upsertAssistantMessageRow")(function* ({
  chatId,
  message,
  memberId,
  modelProvider,
  modelId,
  reasoningEffort,
}: UpsertAssistantMessageRowOptions) {
  const db = yield* PrismaService;

  yield* db.memberAgentConversationAssistantMessage.upsert({
    select: { id: true },
    where: { id: message.id, conversationId: chatId },
    create: {
      id: message.id,
      conversationId: chatId,
      triggeredById: memberId,
      message,
      modelProvider,
      modelId,
      reasoningEffort,
    },
    update: { message },
  });
});

export interface PersistAssistantSegmentOptions {
  chatId: string;
  segmentMessage: AgentUIMessage;
  boundaryNow: number;
  nextSegment: {
    id: string;
    startedAt: number;
    triggeredById: string;
  };
  memberId: string;
  modelProvider: ModelProvider;
  modelId: string;
  reasoningEffort?: ReasoningEffort;
}

export const persistAssistantSegment = Effect.fn("ai.persistAssistantSegment")(function* ({
  chatId,
  segmentMessage,
  boundaryNow,
  nextSegment,
  memberId,
  modelProvider,
  modelId,
  reasoningEffort,
}: PersistAssistantSegmentOptions) {
  const db = yield* PrismaService;

  const settledMessage = settleMessageTiming(settleStreamingParts(segmentMessage), boundaryNow);

  yield* upsertAssistantMessageRow({
    chatId,
    message: settledMessage,
    memberId,
    modelProvider,
    modelId,
    reasoningEffort,
  });

  yield* db.$transaction(
    Effect.gen(function* () {
      const lastEvent = yield* db.memberAgentConversationEvent.findFirst({
        where: { conversationId: chatId },
        orderBy: { sortPath: "desc" },
        select: { sortPath: true },
      });
      const segmentEventId = clampSortPath({
        candidate: createUlid(boundaryNow),
        lastSortPath: lastEvent?.sortPath ?? null,
        nowMs: boundaryNow,
      });

      yield* db.memberAgentConversationEvent.upsert({
        select: { id: true },
        where: { assistantMessageId: segmentMessage.id, conversationId: chatId },
        create: {
          id: segmentEventId,
          conversationId: chatId,
          sortPath: segmentEventId,
          assistantMessageId: segmentMessage.id,
        },
        update: {},
      });

      yield* insertAssistantPlaceholder({
        chatId,
        assistantMessageId: nextSegment.id,
        startedAt: nextSegment.startedAt,
        triggeredById: nextSegment.triggeredById,
        modelProvider,
        modelId,
        reasoningEffort,
      });

      yield* db.memberAgentConversation.update({
        select: { id: true },
        where: { id: chatId },
        data: { lastMessageAt: new Date(boundaryNow) },
      });

      yield* refreshConversationCounts(chatId);
    }),
    { timeout: PERSISTENCE_TRANSACTION_TIMEOUT_MS },
  );

  return settledMessage;
});

export const persistAssistantResponse = Effect.fn("ai.persistAssistantResponse")(function* ({
  chatId,
  streamId,
  memberId,
  modelProvider,
  modelId,
  reasoningEffort,
  responseMessage,
}: PersistAssistantResponseOptions) {
  const db = yield* PrismaService;

  const respondedAt = yield* Clock.currentTimeMillis;
  const settledMessage = withTraceId(
    settleMessageTiming(settleStreamingParts(responseMessage), respondedAt),
    streamId,
  );

  yield* upsertAssistantMessageRow({
    chatId,
    message: settledMessage,
    memberId,
    modelProvider,
    modelId,
    reasoningEffort,
  });

  yield* db.$transaction(
    Effect.gen(function* () {
      const lastEvent = yield* db.memberAgentConversationEvent.findFirst({
        where: { conversationId: chatId },
        orderBy: { sortPath: "desc" },
        select: { sortPath: true },
      });
      const eventId = clampSortPath({
        candidate: createUlid(respondedAt),
        lastSortPath: lastEvent?.sortPath ?? null,
        nowMs: respondedAt,
      });

      yield* db.memberAgentConversationEvent.upsert({
        select: { id: true },
        where: { assistantMessageId: responseMessage.id, conversationId: chatId },
        create: {
          id: eventId,
          conversationId: chatId,
          sortPath: eventId,
          assistantMessageId: responseMessage.id,
        },
        update: {},
      });

      yield* db.memberAgentConversation.update({
        select: { id: true },
        where: { id: chatId },
        data: {
          hasError: endedInFailure(settledMessage),
          lastMessageAt: new Date(respondedAt),
        },
      });

      yield* db.memberAgentConversation.updateMany({
        where: { id: chatId, ongoingStreamId: streamId },
        data: {
          ongoingStreamId: null,
          generationRequestedAt: null,
          queuePausedAt: null,
          lastRespondedAt: new Date(respondedAt),
          lastRespondedById: memberId,
        },
      });

      yield* refreshConversationCounts(chatId);
    }),
    { timeout: PERSISTENCE_TRANSACTION_TIMEOUT_MS },
  );
});

export type PersistAssistantResponseFailure = Effect.Effect.Error<
  ReturnType<typeof persistAssistantResponse>
>;
