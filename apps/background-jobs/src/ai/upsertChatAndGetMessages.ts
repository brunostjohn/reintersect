import type { ReasoningEffort } from "@reintersect/effect/schema";
import type { ClientToolResult } from "#ai/clientTools/index";
import type { AgentUIMessage } from "#exports/ai/index";
import {
  agentConversationWritableBy,
  type ModelProvider,
  PrismaService,
} from "@reintersect/database";
import { clampSortPath } from "@reintersect/database/ulid";
import { convertToModelMessages, validateUIMessages } from "@reintersect/effect/ai";
import { InvalidTiptapContentError } from "@reintersect/effect/errors";
import {
  containsSystemMetadataSentinel,
  SYSTEM_METADATA_SENTINEL_REJECTION,
} from "@reintersect/effect/utils";
import { Array, Clock, Effect, Option, pipe, Schema } from "effect";
import { cancelUnansweredClientTools } from "#ai/cancelUnansweredClientTools";
import { eventsToUiMessages } from "#ai/eventsToUiMessages";
import { renderSystemEvent } from "#ai/renderSystemEvent";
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

export class ConversationAccessRevokedError extends Schema.TaggedError<ConversationAccessRevokedError>()(
  "ConversationAccessRevokedError",
  {
    conversationId: Schema.String,
    memberId: Schema.String,
  },
) {}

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
  userId: string;
  newUiMessage?: AgentUIMessage;
  clientToolResult?: ClientToolResult;
}

const userTurnOf = (message: AgentUIMessage | undefined) =>
  Option.fromNullable(message).pipe(
    Option.flatMap((turn) =>
      Option.map(Option.fromNullable(getUserContent(turn)), (content) => ({
        id: turn.id,
        content,
      })),
    ),
  );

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
  userId,
  clientToolResult,
}: UpsertChatAndGetMessagesOptions) {
  const db = yield* PrismaService;

  const userTurn = userTurnOf(newUiMessage);

  if (Option.exists(userTurn, ({ content }) => containsSystemMetadataSentinel(content))) {
    return yield* new InvalidTiptapContentError({ message: SYSTEM_METADATA_SENTINEL_REJECTION });
  }

  const existing = yield* db.memberAgentConversation
    .findUnique({ where: { id: chatId } })
    .pipe(Effect.map(Option.fromNullable));

  const chat = yield* Option.match(existing, {
    onNone: () =>
      db.memberAgentConversation.create({
        data: {
          id: chatId,
          ongoingStreamId: streamId,
          title: "New Chat",
          memberId,
          organizationId,
          modelProvider,
          modelId,
          reasoningEffort,
        },
      }),
    onSome: () =>
      Effect.gen(function* () {
        const writable = yield* db.memberAgentConversation
          .findFirst({
            where: {
              id: chatId,
              AND: [agentConversationWritableBy({ memberId, orgId: organizationId, userId })],
            },
            select: { id: true },
          })
          .pipe(Effect.map(Option.fromNullable));

        if (Option.isNone(writable)) {
          return yield* new ConversationAccessRevokedError({ conversationId: chatId, memberId });
        }

        return yield* db.memberAgentConversation.update({
          where: { id: chatId },
          data: {
            ongoingStreamId: streamId,
            generationRequestedAt: null,
            hasError: false,
            modelProvider,
            modelId,
            reasoningEffort,
          },
        });
      }),
  });

  yield* Option.match(Option.fromNullable(clientToolResult), {
    onNone: () => Effect.void,
    onSome: (result) => resolveClientToolCall({ chatId, ...result }),
  });

  yield* Effect.transposeMapOption(userTurn, ({ id: userMessageId, content }) =>
    Effect.gen(function* () {
      const userEventId = yield* Option.fromNullable(eventId);
      const now = yield* Clock.currentTimeMillis;

      yield* db.$transaction(
        Effect.gen(function* () {
          yield* db.memberAgentConversationUserMessage.upsert({
            where: { id: userMessageId, conversationId: chat.id },
            create: {
              id: userMessageId,
              conversationId: chat.id,
              authorId: memberId,
              content,
            },
            update: { content },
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
              userMessageId,
            },
            update: {},
          });
        }),
      );
    }),
  );

  const events = yield* db.memberAgentConversationEvent.findMany({
    where: { conversationId: chat.id },
    orderBy: [{ sortPath: "asc" }, { id: "asc" }],
    include: {
      userMessage: {
        include: { author: { select: { user: { select: { firstName: true, lastName: true } } } } },
      },
      assistantMessage: true,
      systemEvent: true,
    },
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

  const renderedEvents = yield* Effect.forEach(historyEvents, (event) =>
    Effect.transposeMapOption(Option.fromNullable(event.systemEvent), (systemEvent) =>
      renderSystemEvent({ chat, event: systemEvent }),
    ).pipe(Effect.map((systemEvent) => ({ ...event, systemEvent: Option.getOrNull(systemEvent) }))),
  );

  const { messages: dbUiMessages, cancelled } = cancelUnansweredClientTools(
    eventsToUiMessages(renderedEvents, { attributeSenders: chat.hasMultipleParticipants }),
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
