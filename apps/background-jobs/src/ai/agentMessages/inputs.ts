import type { ActorIdentitySource } from "@reintersect/effect/utils";
import type { JSONContent } from "@tiptap/core";
import type { AgentMessageAttachment, AgentMessageInput, AgentMessageRowKind } from "./types.ts";
import { ACTOR_IDENTITY_SELECT, type Prisma } from "@reintersect/database";
import { actorLabel, type BriefUser, personLabel } from "#ai/execute/text";
import { MESSAGE_ATTACHMENTS_SELECT } from "#ai/messageAttachments";

const REINTERSECT_AUTHOR = "Reintersect";

export const AGENT_MESSAGE_REPLY_SELECT = {
  id: true,
  postId: true,
  content: true,
  attachments: MESSAGE_ATTACHMENTS_SELECT,
  createdAt: true,
  saidAt: true,
  editedAt: true,
  replyToMessageId: true,
  author: { select: ACTOR_IDENTITY_SELECT },
} satisfies Prisma.TeamMessageBoardPostCommentSelect;

export const AGENT_MESSAGE_DIRECT_SELECT = {
  id: true,
  kind: true,
  content: true,
  attachments: MESSAGE_ATTACHMENTS_SELECT,
  createdAt: true,
  editedAt: true,
  replyToMessageId: true,
  callId: true,
  systemData: true,
  fromMember: { select: { user: { select: { firstName: true, lastName: true } } } },
} satisfies Prisma.MemberChatMessageSelect;

interface ActorAuthored {
  readonly author: ActorIdentitySource;
}

export interface ReplyMessageSource extends ActorAuthored {
  readonly id: string;
  readonly postId?: string | null;
  readonly content: unknown;
  readonly attachments?: ReadonlyArray<AgentMessageAttachment>;
  readonly createdAt: Date;
  readonly saidAt?: Date | null;
  readonly editedAt?: Date | null;
  readonly replyToMessageId?: string | null;
}

export const replyMessageInput = (row: ReplyMessageSource): AgentMessageInput => ({
  id: row.id,
  origin: "reply",
  kind: "message",
  authorName: actorLabel(row.author),
  authorKind: row.author.kind,
  createdAt: row.saidAt ?? row.createdAt,
  editedAt: row.editedAt ?? null,
  content: row.content as JSONContent,
  attachments: row.attachments ?? [],
  replyToMessageId: row.replyToMessageId ?? null,
  postId: row.postId ?? null,
  callId: null,
  systemData: null,
});

export interface PostMessageSource extends ActorAuthored {
  readonly id: string;
  readonly content: unknown;
  readonly createdAt: Date;
}

export const postMessageInput = (post: PostMessageSource): AgentMessageInput => ({
  id: post.id,
  origin: "post",
  kind: "message",
  authorName: actorLabel(post.author),
  authorKind: post.author.kind,
  createdAt: post.createdAt,
  editedAt: null,
  content: post.content as JSONContent,
  attachments: [],
  replyToMessageId: null,
  postId: post.id,
  callId: null,
  systemData: null,
});

export interface DirectMessageSource {
  readonly id: string;
  readonly kind: AgentMessageRowKind;
  readonly content: unknown;
  readonly attachments?: ReadonlyArray<AgentMessageAttachment>;
  readonly createdAt: Date;
  readonly editedAt?: Date | null;
  readonly replyToMessageId?: string | null;
  readonly callId?: string | null;
  readonly systemData?: unknown;
  readonly fromMember: { readonly user: BriefUser | null };
}

export const directMessageInput = (row: DirectMessageSource): AgentMessageInput => ({
  id: row.id,
  origin: "direct",
  kind: row.kind,
  authorName: row.kind === "agent" ? REINTERSECT_AUTHOR : personLabel(row.fromMember.user),
  authorKind: row.kind === "agent" ? "agent" : "member",
  createdAt: row.createdAt,
  editedAt: row.editedAt ?? null,
  content: row.content as JSONContent,
  attachments: row.attachments ?? [],
  replyToMessageId: row.replyToMessageId ?? null,
  postId: null,
  callId: row.callId ?? null,
  systemData: row.systemData ?? null,
});

export interface DocumentMessageSource {
  readonly id: string;
  readonly origin: AgentMessageInput["origin"];
  readonly postId: string | null;
  readonly content: unknown;
  readonly authorName: string;
  readonly createdAt: Date;
}

export const documentMessageInput = (source: DocumentMessageSource): AgentMessageInput => ({
  ...source,
  content: source.content as JSONContent,
  kind: "message",
  authorKind: "member",
  editedAt: null,
  attachments: [],
  replyToMessageId: null,
  callId: null,
  systemData: null,
});
