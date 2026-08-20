import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { AgentMessageFeedbackRating } from "@reintersect/effect/schema";
import type { JSONContent } from "@tiptap/core";

export interface MessageFeedback {
  id: string;
  rating: AgentMessageFeedbackRating;
  reason: string | null;
}

export interface ConversationEventRow {
  id: string;
  sortPath: string;
  userMessage?: { id: string; content: unknown; createdAt: number } | null;
  assistantMessage?: {
    id: string;
    message: unknown;
    createdAt: number;
    feedback?: readonly MessageFeedback[];
  } | null;
  systemEvent?: { id: string } | null;
}

export interface ConversationMessageMeta {
  createdAt: number;
  eventId: string;
  feedback?: MessageFeedback;
  sortPath: string;
}

const toChatMessage = (event: ConversationEventRow): AgentUIMessage | null => {
  if (event.userMessage) {
    return {
      id: event.userMessage.id,
      role: "user",
      parts: [{ type: "data-userContent", data: event.userMessage.content as JSONContent }],
    };
  }

  if (event.assistantMessage) {
    return event.assistantMessage.message as AgentUIMessage;
  }

  return null;
};

const toMessageMeta = (event: ConversationEventRow): [string, ConversationMessageMeta][] => {
  const message = event.userMessage ?? event.assistantMessage;

  if (!message) return [];

  return [
    [
      message.id,
      {
        createdAt: message.createdAt,
        eventId: event.id,
        feedback: event.assistantMessage?.feedback?.[0],
        sortPath: event.sortPath,
      },
    ],
  ];
};

export const eventsToChatMessages = (events: readonly ConversationEventRow[]): AgentUIMessage[] =>
  events.flatMap((event) => {
    const message = toChatMessage(event);

    return message === null ? [] : [message];
  });

export const conversationMessageMeta = (
  events: readonly ConversationEventRow[],
): ReadonlyMap<string, ConversationMessageMeta> => new Map(events.flatMap(toMessageMeta));
