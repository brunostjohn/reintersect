import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { AgentMessageFeedbackRating } from "@reintersect/effect/schema";
import type { JSONContent } from "@tiptap/core";

export interface MessageFeedback {
  id: string;
  rating: AgentMessageFeedbackRating;
  reason: string | null;
}

export interface MessageReaction {
  id: string;
  emoji: string;
  member?: {
    id: string;
    user?: {
      id: string;
      firstName?: string | null;
      lastName?: string | null;
    };
  };
}

export interface MessageAuthor {
  memberId: string;
  firstName: string | null;
  lastName: string | null;
  image: string | null;
}

interface MessageAuthorRow {
  id: string;
  user?: {
    firstName?: string | null;
    lastName?: string | null;
    image?: string | null;
  } | null;
}

export interface ConversationUserMessageRow {
  id: string;
  content: unknown;
  createdAt: number;
  authorId?: string;
  author?: MessageAuthorRow | null;
  reactions?: readonly MessageReaction[];
}

export interface ConversationEventRow {
  id: string;
  sortPath: string;
  userMessage?: ConversationUserMessageRow | null;
  assistantMessage?: {
    id: string;
    message: unknown;
    createdAt: number;
    feedback?: readonly MessageFeedback[];
    reactions?: readonly MessageReaction[];
  } | null;
  systemEvent?: { id: string } | null;
}

export interface ConversationMessageMeta {
  createdAt: number;
  eventId: string;
  feedback?: MessageFeedback;
  sortPath: string;
  author?: MessageAuthor;
  reactions?: readonly MessageReaction[];
}

export const authorDisplayName = (author: MessageAuthor) =>
  [author.firstName, author.lastName].filter(Boolean).join(" ") || "Teammate";

export const toMessageAuthor = (
  userMessage: Pick<ConversationUserMessageRow, "author" | "authorId">,
): MessageAuthor | undefined => {
  const memberId = userMessage.author?.id ?? userMessage.authorId;

  if (memberId === undefined) return undefined;

  return {
    memberId,
    firstName: userMessage.author?.user?.firstName ?? null,
    lastName: userMessage.author?.user?.lastName ?? null,
    image: userMessage.author?.user?.image ?? null,
  };
};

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
        reactions: message.reactions,
        ...(event.userMessage && { author: toMessageAuthor(event.userMessage) }),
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
