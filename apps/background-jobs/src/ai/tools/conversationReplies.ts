import type { JSONContent } from "@tiptap/core";
import type { AttachmentSummary } from "#ai/tools/attachmentSummaries";
import { ACTOR_IDENTITY_SELECT, type Prisma } from "@reintersect/database";
import { getChatMessagePermalink, getReplyPermalink } from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Array, Effect, HashMap, Option, pipe, Schema } from "effect";
import { formatActorName } from "#ai/tools/lib";
import { appendPollResults } from "#polls/results";
import { CONNECT_LOCAL_AUTHOR_KINDS } from "#services/connectedCircles";

const EXCERPT_MAX_CHARS = 160;

export class ConversationNotFoundError extends Schema.TaggedError<ConversationNotFoundError>()(
  "ConversationNotFoundError",
  { conversationId: Schema.String, guidance: Schema.String, message: Schema.String },
) {}

export class ConversationMergedError extends Schema.TaggedError<ConversationMergedError>()(
  "ConversationMergedError",
  {
    conversationId: Schema.String,
    mergedIntoId: Schema.String,
    mergedIntoTitle: Schema.NullOr(Schema.String),
    url: Schema.NullOr(Schema.String),
    guidance: Schema.String,
    message: Schema.String,
  },
) {}

export class InvalidConversationMessageCursorError extends Schema.TaggedError<InvalidConversationMessageCursorError>()(
  "InvalidConversationMessageCursorError",
  {
    conversationId: Schema.String,
    cursor: Schema.String,
    guidance: Schema.String,
    message: Schema.String,
  },
) {}

export const MESSAGE_LINK_SELECT = {
  id: true,
  postId: true,
  repliesToId: true,
  streamEntry: { select: { id: true } },
} as const;

export const REPLY_TARGET_SELECT = {
  id: true,
  teamId: true,
  internal: true,
  content: true,
  author: { select: ACTOR_IDENTITY_SELECT },
} as const;

export type ReplyTargetRow = Prisma.TeamMessageBoardPostCommentGetPayload<{
  select: typeof REPLY_TARGET_SELECT;
}>;

export const REPLY_SELECT = {
  ...MESSAGE_LINK_SELECT,
  replyToMessageId: true,
  content: true,
  createdAt: true,
  saidAt: true,
  author: { select: ACTOR_IDENTITY_SELECT },
  replyToMessage: { select: REPLY_TARGET_SELECT },
} as const;

export type ReplyRow = Prisma.TeamMessageBoardPostCommentGetPayload<{
  select: typeof REPLY_SELECT;
}>;

export interface MessageLinkRow {
  readonly id: string;
  readonly postId?: string | null;
  readonly repliesToId: string | null;
  readonly streamEntry?: { readonly id: string } | null;
}

export const isChatMessage = (message: Pick<MessageLinkRow, "postId" | "streamEntry">) =>
  message.streamEntry != null || message.postId === null;

interface MessageUrlOptions {
  readonly message: MessageLinkRow;
  readonly postId: string;
  readonly teamSlug: string;
}

export const messageUrl = ({ message, postId, teamSlug }: MessageUrlOptions) =>
  isChatMessage(message)
    ? getChatMessagePermalink({ origin: appUrl, teamSlug, messageId: message.id })
    : getReplyPermalink({
        origin: appUrl,
        parentReplyId: message.repliesToId,
        postId: message.postId ?? postId,
        replyId: message.id,
        teamSlug,
      });

export const messageExcerpt = (content: unknown) =>
  Effect.map(convertToPlainText("comments", content as JSONContent), (text) => {
    const line = text.replace(/\s+/gu, " ").trim();

    return line.length > EXCERPT_MAX_CHARS ? `${line.slice(0, EXCERPT_MAX_CHARS - 1)}…` : line;
  });

const sharedTarget = (target: ReplyTargetRow) =>
  !(target.internal || Array.contains<string>(CONNECT_LOCAL_AUTHOR_KINDS, target.author.kind));

export interface VisibleReplyTargetOptions {
  readonly circleId: string | undefined;
  readonly sharedOnly: boolean;
  readonly target: ReplyTargetRow | null | undefined;
}

export const visibleReplyTarget = ({ circleId, sharedOnly, target }: VisibleReplyTargetOptions) =>
  pipe(
    Option.fromNullable(target),
    Option.filter(({ teamId }) => teamId === circleId),
    Option.filter((row) => !sharedOnly || sharedTarget(row)),
  );

interface ReplyTargetOptions {
  readonly circleId: string | undefined;
  readonly reply: ReplyRow;
  readonly sharedOnly: boolean;
}

const replyTarget = ({ circleId, reply, sharedOnly }: ReplyTargetOptions) =>
  pipe(
    visibleReplyTarget({ circleId, sharedOnly, target: reply.replyToMessage }),
    Effect.transposeMapOption((target) =>
      Effect.map(messageExcerpt(target.content), (excerpt) => ({
        messageId: target.id,
        authorName: formatActorName(target.author),
        excerpt,
      })),
    ),
  );

interface ResolveReplyOptions {
  readonly attachments?: ReadonlyArray<AttachmentSummary>;
  readonly circleId?: string;
  readonly integrationBlocks?: HashMap.HashMap<string, string>;
  readonly pollResults?: ReadonlyArray<{ readonly text: string }>;
  readonly postId: string;
  readonly reply: ReplyRow;
  readonly sharedOnly?: boolean;
  readonly teamSlug: string;
}

export const resolveReply = Effect.fn("ai.ReadConversation.resolveReply")(function* ({
  attachments = [],
  circleId,
  integrationBlocks = HashMap.empty(),
  pollResults = [],
  postId,
  reply,
  sharedOnly = false,
  teamSlug,
}: ResolveReplyOptions) {
  const content = yield* convertToPlainText("comments", reply.content as JSONContent, {
    assetMarkers: true,
    integrationBlocks,
  });
  const replyTo = Option.getOrUndefined(yield* replyTarget({ circleId, reply, sharedOnly }));

  return {
    id: reply.id,
    parentReplyId: reply.repliesToId,
    content: appendPollResults(content, pollResults),
    authorName: formatActorName(reply.author),
    authorMemberId: reply.author.kind === "member" ? (reply.author.member?.id ?? null) : null,
    createdAt: reply.saidAt ?? reply.createdAt,
    url: messageUrl({ message: reply, postId, teamSlug }),
    ...(replyTo && { replyTo }),
    attachments,
  };
});
