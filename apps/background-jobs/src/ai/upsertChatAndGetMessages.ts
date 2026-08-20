import type { ReasoningEffort } from "@reintersect/effect/schema";
import type { ClientToolResult } from "#ai/clientTools/index";
import type { AgentUIMessage } from "#exports/ai/index";
import { type ModelProvider, PrismaService } from "@reintersect/database";
import { clampSortPath } from "@reintersect/database/ulid";
import { convertToModelMessages, validateUIMessages } from "@reintersect/effect/ai";
import { Array, Clock, Effect, Option, pipe } from "effect";
import { cancelUnansweredClientTools } from "#ai/cancelUnansweredClientTools";
import { eventsToUiMessages } from "#ai/eventsToUiMessages";
import { resolveClientToolCall } from "#ai/resolveClientToolCall";
import { getUserContent } from "#exports/ai/index";

export const refreshConversationCounts = Effect.fn("ai.refreshConversationCounts")(function* (
  chatId: string,
) {
  const db = yield* PrismaService;

  const eventCount = yield* db.memberAgentConversationEvent.count({
    where: { conversationId: chatId },
  });
  const messageCount = yield* db.memberAgentConversationEvent.count({
    where: { conversationId: chatId, systemEventId: null },
  });

  yield* db.memberAgentConversation.update({
    where: { id: chatId },
    data: { eventCount, messageCount },
  });
});

export interface UpsertChatAndGetMessagesOptions {
  chatId: string;
  streamId: string;
  eventId?: string;
  assistantMessageId?: string;
  modelProvider: ModelProvider;
  modelId: string;
  reasoningEffort?: ReasoningEffort;
  memberId: string;
  organizationId: string;
  newUiMessage: AgentUIMessage;
  clientToolResult?: ClientToolResult;
}

export const upsertChatAndGetMessages = Effect.fn("ai.upsertChatAndGetMessages")(function* ({
  chatId,
  streamId,
  eventId,
  assistantMessageId,
  modelProvider,
  modelId,
  reasoningEffort,
  newUiMessage,
  memberId,
  organizationId,
  clientToolResult,
}: UpsertChatAndGetMessagesOptions) {
  const db = yield* PrismaService;

  const chat = yield* db.memberAgentConversation.upsert({
    where: { id: chatId, memberId },
    update: {
      ongoingStreamId: streamId,
      generationRequestedAt: null,
      hasError: false,
      modelProvider,
      modelId,
      reasoningEffort,
    },
    create: {
      id: chatId,
      ongoingStreamId: streamId,
      title: "New Chat",
      memberId,
      organizationId,
      modelProvider,
      modelId,
      reasoningEffort,
    },
  });

  yield* Option.match(Option.fromNullable(clientToolResult), {
    onNone: () => Effect.void,
    onSome: (result) => resolveClientToolCall({ chatId, ...result }),
  });

  const userContent = getUserContent(newUiMessage);

  if (userContent !== undefined) {
    const userEventId = yield* Option.fromNullable(eventId);
    const now = yield* Clock.currentTimeMillis;

    yield* db.$transaction(
      Effect.gen(function* () {
        yield* db.memberAgentConversationUserMessage.upsert({
          where: { id: newUiMessage.id, conversationId: chat.id },
          create: {
            id: newUiMessage.id,
            conversationId: chat.id,
            authorId: memberId,
            content: userContent,
          },
          update: { content: userContent },
        });

        const lastEvent = yield* db.memberAgentConversationEvent.findFirst({
          where: { conversationId: chat.id },
          orderBy: { sortPath: "desc" },
          select: { sortPath: true },
        });

        yield* db.memberAgentConversationEvent.upsert({
          where: { id: userEventId, conversationId: chat.id },
          create: {
            id: userEventId,
            conversationId: chat.id,
            sortPath: clampSortPath({
              candidate: userEventId,
              lastSortPath: lastEvent?.sortPath ?? null,
              nowMs: now,
            }),
            userMessageId: newUiMessage.id,
          },
          update: {},
        });
      }),
    );
  }

  const events = yield* db.memberAgentConversationEvent.findMany({
    where: { conversationId: chat.id },
    orderBy: [{ sortPath: "asc" }, { id: "asc" }],
    include: { userMessage: true, assistantMessage: true, systemEvent: true },
  });

  const [historyEvents, placeholderEvents] = Array.partition(
    events,
    (event) => assistantMessageId !== undefined && event.assistantMessageId === assistantMessageId,
  );
  const startedAt = pipe(
    Array.head(placeholderEvents),
    Option.flatMapNullable(
      (event) => (event.assistantMessage?.message as AgentUIMessage | null)?.metadata?.timing,
    ),
    Option.map((timing) => timing.startedAt),
    Option.getOrUndefined,
  );

  const { messages: dbUiMessages, cancelled } = cancelUnansweredClientTools(
    eventsToUiMessages(historyEvents),
  );

  yield* Effect.annotateCurrentSpan("cancelledClientToolCalls", cancelled.length);
  yield* Effect.forEach(
    cancelled,
    (message) =>
      db.memberAgentConversationAssistantMessage.update({
        where: { id: message.id, conversationId: chat.id },
        data: { message },
      }),
    { discard: true },
  );

  yield* refreshConversationCounts(chat.id);

  const fullUiMessages = yield* validateUIMessages({
    messages: dbUiMessages,
  });
  const messages = yield* convertToModelMessages(fullUiMessages);

  return {
    chat,
    startedAt,
    uiMessages: fullUiMessages,
    modelMessages: messages,
  };
});
