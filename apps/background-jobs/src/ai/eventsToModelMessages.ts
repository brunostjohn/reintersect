import type {
  AgentHistoryEventKind,
  AgentHistoryEventSkipReason,
  AgentHistoryLoadPurpose,
  AnalyticsSubject,
} from "@reintersect/effect/services";
import type { RenderSystemEventOptions } from "#ai/renderSystemEvent";
import type { AgentUIMessage } from "#exports/ai/index";
import {
  type AssistantTranscriptMessageRow,
  assembleAssistantMessageRow,
} from "@reintersect/database/agentTranscript/prisma";
import {
  convertToModelMessages,
  validateUIMessages,
  validationIssues,
} from "@reintersect/effect/ai";
import { AnalyticsService } from "@reintersect/effect/services";
import { Array, Effect, Option } from "effect";
import { cancelUnansweredClientTools } from "#ai/cancelUnansweredClientTools";
import { replayableModelMessage } from "#ai/connectedTools/toolsModelOutput";
import { settleContinuedTail } from "#ai/continuedReply";
import { type AgentConversationUserMessageRow, eventsToUiMessages } from "#ai/eventsToUiMessages";
import { renderSystemEvent } from "#ai/renderSystemEvent";

export interface ConversationEventWithRelations {
  readonly id: string;
  readonly sortPath: string;
  readonly userMessage: AgentConversationUserMessageRow | null;
  readonly assistantMessage: AssistantTranscriptMessageRow | null;
  readonly systemEvent: RenderSystemEventOptions["event"] | null;
}

export interface EventsToModelMessagesOptions {
  readonly chat: RenderSystemEventOptions["chat"] & { readonly hasMultipleParticipants: boolean };
  readonly events: readonly ConversationEventWithRelations[];
  readonly user: AnalyticsSubject;
  readonly loadPurpose: AgentHistoryLoadPurpose;
  readonly codingEnabled?: boolean;
}

interface SkipEventOptions {
  readonly conversationId: string;
  readonly eventId: string;
  readonly eventKind: AgentHistoryEventKind;
  readonly reason: AgentHistoryEventSkipReason;
  readonly loadPurpose: AgentHistoryLoadPurpose;
  readonly user: AnalyticsSubject;
  readonly field?: string;
  readonly issues?: ReadonlyArray<string>;
}

const skipEvent = Effect.fnUntraced(function* ({
  conversationId,
  eventId,
  eventKind,
  reason,
  loadPurpose,
  user,
  field,
  issues,
}: SkipEventOptions) {
  const analytics = yield* AnalyticsService;

  yield* Effect.logWarning("Skipped an invalid conversation event", {
    conversationId,
    eventId,
    eventKind,
    reason,
    field,
    issues,
  });

  yield* analytics.forSubject(user).capture("agent_history_event_skipped", {
    conversation_id: conversationId,
    event_id: eventId,
    event_kind: eventKind,
    reason,
    load_purpose: loadPurpose,
    $insert_id: `agent-history-event-skipped-${loadPurpose}-${eventId}`,
  });
});

interface RenderEventOptions extends Omit<EventsToModelMessagesOptions, "events"> {
  readonly event: ConversationEventWithRelations;
}

const renderEvent = Effect.fnUntraced(function* ({
  chat,
  codingEnabled,
  event,
  loadPurpose,
  user,
}: RenderEventOptions) {
  const skipped = { conversationId: chat.id, eventId: event.id, loadPurpose, user };

  if (event.systemEvent !== null) {
    return yield* renderSystemEvent({
      chat,
      event: event.systemEvent,
      sortPath: event.sortPath,
      attributeSenders: chat.hasMultipleParticipants,
      codingEnabled,
    }).pipe(
      Effect.map((systemEvent) => Option.some({ ...event, systemEvent })),
      Effect.catchTag("SystemEventDataInvalidError", () =>
        skipEvent({
          ...skipped,
          eventKind: "system_event",
          reason: "invalid_system_event_data",
        }).pipe(Effect.as(Option.none())),
      ),
    );
  }

  if (event.assistantMessage !== null) {
    const message = yield* Effect.orDie(assembleAssistantMessageRow(event.assistantMessage));

    return yield* validateUIMessages<AgentUIMessage>({ messages: [message] }).pipe(
      Effect.as(
        Option.some({
          ...event,
          assistantMessage: { id: event.assistantMessage.id, message },
          systemEvent: null,
        }),
      ),
      Effect.catchTag("AiGenerationError", (failure) =>
        skipEvent({
          ...skipped,
          eventKind: "assistant_message",
          reason: "invalid_ui_message",
          ...validationIssues(failure),
        }).pipe(Effect.as(Option.none())),
      ),
    );
  }

  return Option.some({ ...event, systemEvent: null });
});

export const eventsToModelMessages = Effect.fn("ai.eventsToModelMessages")(function* ({
  chat,
  events,
  codingEnabled,
  loadPurpose,
  user,
}: EventsToModelMessagesOptions) {
  const renderedEvents = yield* Effect.forEach(events, (event) =>
    renderEvent({ chat, codingEnabled, event, loadPurpose, user }),
  );

  const { messages, cancelled } = cancelUnansweredClientTools(
    eventsToUiMessages(Array.getSomes(renderedEvents), {
      attributeSenders: chat.hasMultipleParticipants,
      codingEnabled,
    }),
  );

  const uiMessages = yield* validateUIMessages<AgentUIMessage>({
    messages: settleContinuedTail(messages),
  });
  const modelMessages = yield* convertToModelMessages(uiMessages);

  return { uiMessages, modelMessages: Array.map(modelMessages, replayableModelMessage), cancelled };
});
