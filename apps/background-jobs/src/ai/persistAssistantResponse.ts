import type { ReasoningEffort } from "@reintersect/effect/schema";
import type { TranscriptWriter } from "#ai/transcript/index";
import type { AgentUIMessage } from "#exports/ai/index";
import { type ModelProvider, PrismaService } from "@reintersect/database";
import { pendingTurnRows, type TranscriptParentEvent } from "@reintersect/database/agentTranscript";
import { clampSortPath, createUlid } from "@reintersect/database/ulid";
import { Clock, Duration, Effect, Option, pipe, Schedule } from "effect";
import { createTranscriptRows } from "#ai/transcript/index";
import { endedInFailure } from "./agentError";
import { settleMessageTiming } from "./settleMessageTiming";
import { settleStreamingParts } from "./settleStreamingParts";
import { withTraceId } from "./traceMetadata";
import { refreshConversationCounts } from "./upsertChatAndGetMessages";

const PERSISTENCE_TRANSACTION_TIMEOUT_MS = 15_000;

const SEGMENT_BOOKKEEPING_RETRY = Schedule.exponential(Duration.millis(200)).pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(2)),
);

export interface PersistAssistantResponseOptions {
  chatId: string;
  streamId: string;
  memberId: string;
  responseMessage: AgentUIMessage;
  writer: TranscriptWriter;
}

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

  const lastEvent = yield* db.memberAgentConversationEvent.findFirst({
    where: { conversationId: chatId, parentId: null },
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
  const pendingRowsUnder = (parent: TranscriptParentEvent) =>
    pendingTurnRows({
      conversationId: chatId,
      parentEvent: parent,
      messageId: assistantMessageId,
      startedAt,
    });

  yield* db.memberAgentConversationAssistantMessage.upsert({
    select: { id: true },
    where: { id: assistantMessageId, conversationId: chatId },
    create: {
      id: assistantMessageId,
      conversationId: chatId,
      triggeredById,
      message: {
        id: assistantMessageId,
        role: "assistant",
        metadata: { timing: { startedAt, steps: [] } },
        parts: [],
      },
      ...pendingRowsUnder({ id: eventId, sortPath: eventId }).message,
      modelProvider,
      modelId,
      reasoningEffort,
    },
    update: {},
  });

  const parentEvent = yield* db.memberAgentConversationEvent.upsert({
    select: { id: true, sortPath: true },
    where: { assistantMessageId, conversationId: chatId },
    create: {
      id: eventId,
      conversationId: chatId,
      sortPath: eventId,
      assistantMessageId,
    },
    update: {},
  });

  yield* createTranscriptRows(pendingRowsUnder(parentEvent));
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
  modelProvider: ModelProvider;
  modelId: string;
  reasoningEffort?: ReasoningEffort;
  writer: TranscriptWriter;
}

export const persistAssistantSegment = Effect.fn("ai.persistAssistantSegment")(function* ({
  chatId,
  segmentMessage,
  boundaryNow,
  nextSegment,
  modelProvider,
  modelId,
  reasoningEffort,
  writer,
}: PersistAssistantSegmentOptions) {
  const db = yield* PrismaService;

  const settledMessage = settleMessageTiming(settleStreamingParts(segmentMessage), boundaryNow);

  yield* writer.seal(settledMessage);

  yield* db
    .$transaction(
      Effect.gen(function* () {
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
    )
    .pipe(
      Effect.retry({
        schedule: SEGMENT_BOOKKEEPING_RETRY,
        while: ({ _tag }) =>
          _tag === "PrismaConnectionError" || _tag === "PrismaTransactionConflictError",
      }),
    );

  return settledMessage;
});

export const persistAssistantResponse = Effect.fn("ai.persistAssistantResponse")(function* ({
  chatId,
  streamId,
  memberId,
  responseMessage,
  writer,
}: PersistAssistantResponseOptions) {
  const db = yield* PrismaService;

  const respondedAt = yield* Clock.currentTimeMillis;
  const settledMessage = withTraceId(
    settleMessageTiming(settleStreamingParts(responseMessage), respondedAt),
    streamId,
  );

  yield* writer.seal(settledMessage);

  yield* db.$transaction(
    Effect.gen(function* () {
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
