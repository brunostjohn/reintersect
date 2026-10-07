import type { JSONContent } from "@tiptap/core";
import type { AttachmentSummary } from "#ai/tools/attachmentSummaries";
import { ACTOR_IDENTITY_SELECT, type Prisma } from "@reintersect/database";
import { getReplyPermalink } from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Effect, Schema } from "effect";
import { formatActorName } from "#ai/tools/lib";
import { appendPollResults } from "#polls/results";

export class ConversationNotFoundError extends Schema.TaggedError<ConversationNotFoundError>()(
  "ConversationNotFoundError",
  { conversationId: Schema.String, guidance: Schema.String, message: Schema.String },
) {}

export class InvalidConversationReplyCursorError extends Schema.TaggedError<InvalidConversationReplyCursorError>()(
  "InvalidConversationReplyCursorError",
  {
    conversationId: Schema.String,
    cursor: Schema.String,
    guidance: Schema.String,
    message: Schema.String,
  },
) {}

export const REPLY_SELECT = {
  id: true,
  repliesToId: true,
  content: true,
  createdAt: true,
  author: { select: ACTOR_IDENTITY_SELECT },
} as const;

export type ReplyRow = Prisma.TeamMessageBoardPostCommentGetPayload<{
  select: typeof REPLY_SELECT;
}>;

interface ResolveReplyOptions {
  readonly attachments?: ReadonlyArray<AttachmentSummary>;
  readonly pollResults?: ReadonlyArray<{ readonly text: string }>;
  readonly postId: string;
  readonly reply: ReplyRow;
  readonly teamSlug: string;
}

export const resolveReply = Effect.fn("ai.GetConversation.resolveReply")(function* ({
  attachments = [],
  pollResults = [],
  postId,
  reply,
  teamSlug,
}: ResolveReplyOptions) {
  const content = yield* convertToPlainText("comments", reply.content as JSONContent, {
    assetMarkers: true,
  });

  return {
    id: reply.id,
    parentReplyId: reply.repliesToId,
    content: appendPollResults(content, pollResults),
    authorName: formatActorName(reply.author),
    authorMemberId: reply.author.kind === "member" ? (reply.author.member?.id ?? null) : null,
    createdAt: reply.createdAt,
    url: getReplyPermalink({
      origin: appUrl,
      parentReplyId: reply.repliesToId,
      postId,
      replyId: reply.id,
      teamSlug,
    }),
    attachments,
  };
});
