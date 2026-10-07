import { Tool } from "@effect/ai";
import { PrismaService } from "@reintersect/database";
import { InvocationStatus } from "@reintersect/effect/ai";
import { AnalyticsService, CurrentUser } from "@reintersect/effect/services";
import { Schema } from "effect";
import { AttachmentSummary } from "#ai/tools/attachmentSummaries";
import {
  ConversationNotFoundError,
  InvalidConversationReplyCursorError,
} from "#ai/tools/conversationReplies";
import { EntityId, ToolExecutionFailedError } from "#ai/tools/lib";
import { MemoryScheduling } from "#memory/scheduling";

export { ConversationNotFoundError } from "#ai/tools/conversationReplies";
export { GetConversationLive } from "#ai/tools/getConversationLive";

const Reply = Schema.Struct({
  id: Schema.String,
  parentReplyId: Schema.NullOr(Schema.String),
  content: Schema.String,
  authorName: Schema.NullOr(Schema.String),
  authorMemberId: Schema.NullOr(Schema.String),
  createdAt: Schema.Date,
  url: Schema.String,
  attachments: Schema.Array(AttachmentSummary),
});

const REPLY_CURSOR_DESCRIPTION =
  "A reply id from SearchReintersect, or the nextReplyCursor returned by the previous page of this conversation.";

const ReplyCursor = EntityId.pipe(
  Schema.annotations({
    description: REPLY_CURSOR_DESCRIPTION,
    jsonSchema: { type: "string", description: REPLY_CURSOR_DESCRIPTION },
  }),
);

export const GetConversation = Tool.make("GetConversation", {
  parameters: {
    conversationId: Schema.propertySignature(EntityId).annotations({
      description: "Exact conversation ID returned by SearchReintersect or GetConversations.",
    }),
    includeReplies: Schema.Boolean.pipe(
      Schema.annotations({
        description:
          "Whether to include the first page of replies with the conversation. Defaults to true.",
      }),
      Schema.optional,
    ),
    replyCursor: Schema.Union(
      ReplyCursor,
      Schema.Null.pipe(
        Schema.annotations({
          description: "Null, which starts from the first reply exactly like omitting the cursor.",
        }),
      ),
    ).pipe(
      Schema.annotations({
        description:
          "Inclusive reply cursor: the identified reply is returned first. Pass a reply id from SearchReintersect to open that result, or nextReplyCursor, which identifies the first unseen reply, to continue pagination. Omit for the first replies page.",
      }),
      Schema.optional,
    ),
    replyLimit: Schema.Int.pipe(
      Schema.between(1, 50),
      Schema.annotations({ description: "Maximum replies per page, 1-50. Defaults to 20." }),
      Schema.optional,
    ),
  },
  description:
    "Read one conversation by exact ID, including its formal Decision when present and its first page of replies by default. To open a reply found by SearchReintersect, pass the result's conversationId and use its reply id as replyCursor. Set includeReplies to false when only the conversation and Decision are needed.",
  dependencies: [CurrentUser, PrismaService, MemoryScheduling, AnalyticsService],
  success: Schema.Struct({
    id: Schema.String,
    title: Schema.String,
    content: Schema.String,
    authorName: Schema.NullOr(Schema.String),
    authorMemberId: Schema.NullOr(Schema.String),
    circle: Schema.Struct({
      emoji: Schema.String,
      id: Schema.String,
      name: Schema.String,
      slug: Schema.String,
    }),
    createdAt: Schema.Date,
    replyCount: Schema.Number,
    url: Schema.String,
    attachments: Schema.Array(AttachmentSummary),
    decision: Schema.NullOr(
      Schema.Struct({
        id: Schema.String,
        title: Schema.String,
        summary: Schema.String,
        content: Schema.String,
        decidedAt: Schema.Date,
        resolvedByName: Schema.NullOr(Schema.String),
        url: Schema.String,
      }),
    ),
    hasMoreReplies: Schema.Boolean.pipe(
      Schema.annotations({ description: "Whether another reply page is available." }),
      Schema.optional,
    ),
    nextReplyCursor: EntityId.pipe(
      Schema.annotations({
        description:
          "Inclusive cursor identifying the first unseen reply. Pass it as replyCursor to continue without gaps.",
      }),
      Schema.optional,
    ),
    replies: Schema.optional(Schema.Array(Reply)),
  }),
  failure: Schema.Union(
    ConversationNotFoundError,
    InvalidConversationReplyCursorError,
    ToolExecutionFailedError,
  ),
})
  .annotate(Tool.Title, "Get Conversation")
  .annotate(InvocationStatus, {
    invoking: "Opening a conversation",
    invoked: "Opened a conversation",
  })
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);
