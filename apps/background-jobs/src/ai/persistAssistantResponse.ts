import type { ReasoningEffort } from "@reintersect/effect/schema";
import type { AgentUIMessage } from "#exports/ai/index";
import { type ModelProvider, PrismaService } from "@reintersect/database";
import { clampSortPath, createUlid } from "@reintersect/database/ulid";
import { Clock, Effect } from "effect";
import { endedInFailure } from "./agentError";
import { settleMessageTiming } from "./settleMessageTiming";
import { settleStreamingParts } from "./settleStreamingParts";
import { withTraceId } from "./traceMetadata";
import { refreshConversationCounts } from "./upsertChatAndGetMessages";

export interface PersistAssistantResponseOptions {
  chatId: string;
  memberId: string;
  modelProvider: ModelProvider;
  modelId: string;
  reasoningEffort?: ReasoningEffort;
  streamId: string;
  responseMessage: AgentUIMessage;
}

export const persistAssistantResponse = Effect.fn("ai.persistAssistantResponse")(function* ({
  chatId,
  memberId,
  modelProvider,
  modelId,
  reasoningEffort,
  streamId,
  responseMessage,
}: PersistAssistantResponseOptions) {
  const db = yield* PrismaService;

  const respondedAt = yield* Clock.currentTimeMillis;
  const settledMessage = withTraceId(
    settleMessageTiming(settleStreamingParts(responseMessage), respondedAt),
    streamId,
  );

  yield* db.$transaction(
    Effect.gen(function* () {
      yield* db.memberAgentConversationAssistantMessage.upsert({
        where: { id: responseMessage.id, conversationId: chatId },
        create: {
          id: responseMessage.id,
          conversationId: chatId,
          triggeredById: memberId,
          message: settledMessage,
          modelProvider,
          modelId,
          reasoningEffort,
        },
        update: {
          message: settledMessage,
        },
      });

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
        where: { id: chatId },
        data: {
          hasError: endedInFailure(settledMessage),
          lastMessageAt: new Date(respondedAt),
        },
      });

      yield* refreshConversationCounts(chatId);
    }),
  );
});

export type PersistAssistantResponseFailure = Effect.Effect.Error<
  ReturnType<typeof persistAssistantResponse>
>;
