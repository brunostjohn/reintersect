import { Tool } from "@effect/ai";
import { PrismaService } from "@reintersect/database";
import { InvocationStatus } from "@reintersect/effect/ai";
import { AnalyticsService, CurrentUser } from "@reintersect/effect/services";
import { Schema } from "effect";
import { AttachmentSummary } from "#ai/tools/attachmentSummaries";
import { CardDetail } from "#ai/tools/conversationCard";
import {
  ConversationMergedError,
  ConversationNotFoundError,
  InvalidConversationReplyCursorError,
} from "#ai/tools/conversationReplies";
import { EntityId, ToolExecutionFailedError } from "#ai/tools/lib";
import { MemoryScheduling } from "#memory/scheduling";

export { ConversationMergedError, ConversationNotFoundError } from "#ai/tools/conversationReplies";
export { GetConversationLive } from "#ai/tools/getConversationLive";

const Reply = Schema.Struct({
  id: Schema.String,
  parentReplyId: Schema.NullOr(Schema.String),
  content: Schema.String,
  authorName: Schema.NullOr(Schema.String),
  authorMemberId: Schema.NullOr(Schema.String),
  createdAt: Schema.Date,
  url: Schema.String.annotations({
    description:
      "A link to the reply. A chat message links into the circle chat; read around it with ReadCircleChat.",
  }),
  replyTo: Schema.optional(
    Schema.Struct({
      messageId: Schema.String,
      authorName: Schema.NullOr(Schema.String),
      excerpt: Schema.String,
    }),
  ).annotations({ description: "The chat message this reply answers inline, when it has one." }),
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

const BEFORE_CURSOR_DESCRIPTION =
  "Exclusive cursor for reading backwards: returns the replies just before this reply id, oldest first. Pass earlierReplyCursor from the previous page. Setting it reads from the latest end.";

const BeforeCursor = EntityId.pipe(
  Schema.annotations({
    description: BEFORE_CURSOR_DESCRIPTION,
    jsonSchema: { type: "string", description: BEFORE_CURSOR_DESCRIPTION },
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
          "Inclusive reply cursor for reading forward: the identified reply is returned first. Pass a reply id from SearchReintersect to open that result, or nextReplyCursor, which identifies the first unseen reply, to continue pagination. Omit for the first replies page. Ignored when reading from the latest.",
      }),
      Schema.optional,
    ),
    replyLimit: Schema.Int.pipe(
      Schema.between(1, 50),
      Schema.annotations({ description: "Maximum replies per page, 1-50. Defaults to 20." }),
      Schema.optional,
    ),
    from: Schema.optional(
      Schema.Literal("start", "latest").annotations({
        description:
          "Where to read replies from: start reads forward from the first reply, the default; latest reads the newest replies, so a busy conversation can be read from its end.",
      }),
    ),
    before: Schema.optional(BeforeCursor).annotations({
      description: BEFORE_CURSOR_DESCRIPTION,
    }),
  },
  description:
    "Read one conversation by exact ID: where it stands (phase and status, who it waits on and why, what was agreed with a link to the message, open questions, the people taking part), its formal Decision when present, and a page of replies. Replies come from the first one by default; pass from latest to read the newest and before with earlierReplyCursor to page back. To open a reply found by SearchReintersect, pass the result's conversationId and use its reply id as replyCursor. Set includeReplies to false when only the conversation, where it stands and the Decision are needed. A conversation merged into another one returns ConversationMergedError naming the conversation to read instead.",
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
    fromChat: Schema.Boolean.annotations({
      description:
        "True when Reintersect gathered the conversation from the circle chat; it then has no opening post of its own.",
    }),
    card: Schema.NullOr(CardDetail).annotations({
      description: "Where the conversation stands, or null for one without a status.",
    }),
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
    hasEarlierReplies: Schema.Boolean.pipe(
      Schema.annotations({
        description: "Whether older replies exist before this page when reading from the latest.",
      }),
      Schema.optional,
    ),
    earlierReplyCursor: EntityId.pipe(
      Schema.annotations({
        description: "Pass it as before to read the page of replies just before this one.",
      }),
      Schema.optional,
    ),
    replies: Schema.optional(Schema.Array(Reply)),
  }),
  failure: Schema.Union(
    ConversationNotFoundError,
    ConversationMergedError,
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
