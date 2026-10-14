import type { Prisma } from "@reintersect/database/generatedClient";
import type { JSONContent } from "@tiptap/core";

export interface TimelineWrite {
  readonly tx: Prisma.TransactionClient;
}

export interface CreateConversationOptions extends TimelineWrite {
  readonly teamId: string;
  readonly authorActorId: string;
  readonly title: JSONContent;
  readonly content: JSONContent;
  readonly createdAt: Date;
  readonly postId?: string;
  readonly eventId?: string;
  readonly aiGeneratedTitle?: string | null;
}

export interface AppendReplyOptions extends TimelineWrite {
  readonly postId: string;
  readonly authorActorId: string;
  readonly content: JSONContent;
  readonly createdAt: Date;
  readonly repliesToId?: string | null;
  readonly replyToMessageId?: string | null;
  readonly internal?: boolean;
  readonly commentId?: string;
  readonly eventId?: string;
}

export interface AppendChatMessageOptions extends TimelineWrite {
  readonly teamId: string;
  readonly authorActorId: string;
  readonly content: JSONContent;
  readonly createdAt: Date;
  readonly eventId: string;
  readonly postId: string | null;
  readonly replyToMessageId: string | null;
}

export interface AppendedReply {
  readonly commentId: string;
  readonly eventId: string;
  readonly createdAt: Date;
}

export interface AppendCallEventOptions extends TimelineWrite {
  readonly postId: string;
  readonly kind: "callStarted" | "callEnded" | "callMoved";
  readonly callMirrorId: string;
  readonly actorId: string | null;
  readonly callScheduledFor: Date | null;
  readonly eventId: string;
  readonly createdAt: Date;
}

export interface EditConversationOptions extends TimelineWrite {
  readonly postId: string;
  readonly title?: JSONContent;
  readonly content?: JSONContent;
  readonly editedAt: Date;
}

export interface RenameConversationOptions extends TimelineWrite {
  readonly postId: string;
  readonly title: JSONContent;
}

export interface EditReplyOptions extends TimelineWrite {
  readonly commentId: string;
  readonly content: JSONContent;
  readonly editedAt: Date;
}

export interface DeleteConversationOptions extends TimelineWrite {
  readonly postId: string;
}

export interface DeleteReplyOptions extends TimelineWrite {
  readonly commentId: string;
}

export interface TombstoneConversationOptions extends DeleteConversationOptions {
  readonly title: JSONContent;
  readonly content: JSONContent;
}

export interface TombstoneReplyOptions extends DeleteReplyOptions {
  readonly content: JSONContent;
}

export interface RecordActivityOptions {
  readonly eventId: string;
  readonly createdAt: Date;
  readonly teamId: string;
  readonly postId: string;
  readonly actorId: string;
  readonly replyId?: string;
}

export interface FeedPlacement {
  readonly appStreamId: string | null;
  readonly promotedAt: Date | null;
}
