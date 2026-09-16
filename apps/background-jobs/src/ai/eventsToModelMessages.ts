import type { RenderSystemEventOptions } from "#ai/renderSystemEvent";
import type { AgentUIMessage } from "#exports/ai/index";
import { convertToModelMessages, validateUIMessages } from "@reintersect/effect/ai";
import { Effect, Option } from "effect";
import { cancelUnansweredClientTools } from "#ai/cancelUnansweredClientTools";
import { settleContinuedTail } from "#ai/continuedReply";
import { type AgentConversationUserMessageRow, eventsToUiMessages } from "#ai/eventsToUiMessages";
import { renderSystemEvent } from "#ai/renderSystemEvent";

export interface ConversationEventWithRelations {
  readonly id: string;
  readonly sortPath: string;
  readonly userMessage: AgentConversationUserMessageRow | null;
  readonly assistantMessage: { readonly id: string; readonly message: unknown } | null;
  readonly systemEvent: RenderSystemEventOptions["event"] | null;
}

export interface EventsToModelMessagesOptions {
  readonly chat: RenderSystemEventOptions["chat"] & { readonly hasMultipleParticipants: boolean };
  readonly events: readonly ConversationEventWithRelations[];
  readonly codingEnabled?: boolean;
}

export const eventsToModelMessages = Effect.fn("ai.eventsToModelMessages")(function* ({
  chat,
  events,
  codingEnabled,
}: EventsToModelMessagesOptions) {
  const renderedEvents = yield* Effect.forEach(events, (event) =>
    Effect.transposeMapOption(Option.fromNullable(event.systemEvent), (systemEvent) =>
      renderSystemEvent({
        chat,
        event: systemEvent,
        sortPath: event.sortPath,
        attributeSenders: chat.hasMultipleParticipants,
        codingEnabled,
      }),
    ).pipe(Effect.map((systemEvent) => ({ ...event, systemEvent: Option.getOrNull(systemEvent) }))),
  );

  const { messages, cancelled } = cancelUnansweredClientTools(
    eventsToUiMessages(renderedEvents, {
      attributeSenders: chat.hasMultipleParticipants,
      codingEnabled,
    }),
  );

  const uiMessages = yield* validateUIMessages<AgentUIMessage>({
    messages: settleContinuedTail(messages),
  });
  const modelMessages = yield* convertToModelMessages(uiMessages);

  return { uiMessages, modelMessages, cancelled };
});
