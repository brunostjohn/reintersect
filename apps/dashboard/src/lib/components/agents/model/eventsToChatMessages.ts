import type { FileTransformStatus } from "@reintersect/database/zero";
import type { AgentMessageFeedbackRating } from "@reintersect/effect/schema";
import type { ReactionActorUser } from "$lib/components/reactions/reactionActors";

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
    user?: ReactionActorUser | null;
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
  attachments?: readonly MessageAttachment[];
}

export interface MessageAttachment {
  id: string;
  position: number;
  fileUpload?: {
    id: string;
    fileName: string;
    mimeType: string;
    fileSize: number;
    objectUrl?: string;
    width?: number | null;
    height?: number | null;
    blurhash?: string | null;
    pageCount?: number | null;
    renderedPageCount?: number | null;
    imageAnimated?: boolean | null;
    transformStatus?: FileTransformStatus | null;
  } | null;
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
    attachments?: readonly MessageAttachment[];
  } | null;
  systemEvent?: {
    id: string;
    kind: string;
    actorId: string | null;
    data: unknown;
    createdAt: number;
  } | null;
}

export interface ConversationMessageMeta {
  createdAt: number;
  eventId: string;
  feedback?: MessageFeedback;
  sortPath: string;
  author?: MessageAuthor;
  reactions?: readonly MessageReaction[];
  attachments?: readonly MessageAttachment[];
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
        attachments: message.attachments,
        ...(event.userMessage && { author: toMessageAuthor(event.userMessage) }),
      },
    ],
  ];
};

export const conversationMessageMeta = (
  events: readonly ConversationEventRow[],
): ReadonlyMap<string, ConversationMessageMeta> => new Map(events.flatMap(toMessageMeta));
