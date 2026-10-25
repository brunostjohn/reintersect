import type { JSONContent } from "@tiptap/core";
import { createId } from "@paralleldrive/cuid2";
import { createUlid } from "@reintersect/database/ulid";

interface ChatMessageArgs {
  readonly id: string;
  readonly createdAt: number;
  readonly content: JSONContent;
  readonly replyToMessageId: string | undefined;
}

export interface CircleSendArgsOptions extends ChatMessageArgs {
  readonly teamId: string;
  readonly postId: string | undefined;
}

export interface DirectSendArgsOptions extends ChatMessageArgs {
  readonly toMemberId: string;
}

export const circleSendArgs = ({
  teamId,
  postId,
  id,
  createdAt,
  content,
  replyToMessageId,
}: CircleSendArgsOptions) => ({
  teamId,
  id,
  eventId: createUlid(createdAt),
  createdAt,
  content,
  replyToMessageId,
  ...(postId === undefined ? {} : { postId, postSubscriberId: createId() }),
});

export const directSendArgs = ({
  toMemberId,
  id,
  createdAt,
  content,
  replyToMessageId,
}: DirectSendArgsOptions) => ({
  content,
  toMemberId,
  id,
  createdAt,
  conversationId: createId(),
  reverseConversationId: createId(),
  replyToMessageId,
});
