import { Tool } from "@effect/ai";
import { PrismaService } from "@reintersect/database";
import { InvocationStatus } from "@reintersect/effect/ai";
import { AnalyticsService, CurrentUser } from "@reintersect/effect/services";
import { Array, Option, Schema } from "effect";
import { imageTagAssetIds } from "#ai/imageTags";
import { AttachmentSummary } from "#ai/tools/attachmentSummaries";
import { CardDetail } from "#ai/tools/conversationCard";
import { ConversationPosition } from "#ai/tools/conversationMessagePages";
import {
  ConversationMergedError,
  ConversationNotFoundError,
  InvalidConversationMessageCursorError,
} from "#ai/tools/conversationReplies";
import { ConversationResource } from "#ai/tools/conversationResources";
import { EntityId, ToolExecutionFailedError } from "#ai/tools/lib";
import { MemoryScheduling } from "#memory/scheduling";

export { ConversationMergedError, ConversationNotFoundError } from "#ai/tools/conversationReplies";
export { ReadConversationLive } from "#ai/tools/readConversationLive";

const Message = Schema.Struct({
  id: Schema.String,
  role: Schema.Literal("person", "agent"),
  parentReplyId: Schema.NullOr(Schema.String),
  content: Schema.String,
  authorName: Schema.NullOr(Schema.String),
  authorMemberId: Schema.NullOr(Schema.String),
  createdAt: Schema.Date,
  url: Schema.optional(Schema.String).annotations({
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

export const ReadConversation = Tool.make("ReadConversation", {
  parameters: {
    conversationId: Schema.propertySignature(EntityId).annotations({
      description:
        "Circle conversation or agent chat ID from a link, SearchReintersect, or GetConversations.",
    }),
    position: Schema.propertySignature(ConversationPosition).annotations({
      description: "Where to read. To continue, copy previous or next from the last response.",
    }),
    limit: Schema.optional(Schema.Int.pipe(Schema.between(1, 50))).annotations({
      description: "Maximum messages per page, 1-50. Defaults to 20.",
    }),
  },
  description:
    "Read a circle conversation or agent chat with messages ordered oldest first. Choose start, latest, or around a message; copy previous/next to continue. Includes attachments and available conversation status, Decision, and resources.",
  dependencies: [CurrentUser, PrismaService, MemoryScheduling, AnalyticsService],
  success: Schema.Struct({
    id: Schema.String,
    kind: Schema.Literal("post", "agent"),
    title: Schema.String,
    content: Schema.String,
    authorName: Schema.NullOr(Schema.String),
    authorMemberId: Schema.NullOr(Schema.String),
    circle: Schema.NullOr(
      Schema.Struct({
        emoji: Schema.String,
        id: Schema.String,
        name: Schema.String,
        slug: Schema.String,
      }),
    ),
    createdAt: Schema.Date,
    messageCount: Schema.Number,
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
    previous: Schema.NullOr(ConversationPosition).annotations({
      description: "Copy into position to read the previous page; null at the beginning.",
    }),
    next: Schema.NullOr(ConversationPosition).annotations({
      description: "Copy into position to read the next page; null at the end.",
    }),
    messages: Schema.Array(Message),
    resources: Schema.optional(Schema.Array(ConversationResource)),
  }),
  failure: Schema.Union(
    ConversationNotFoundError,
    ConversationMergedError,
    InvalidConversationMessageCursorError,
    ToolExecutionFailedError,
  ),
})
  .annotate(Tool.Title, "Read Conversation")
  .annotate(InvocationStatus, {
    invoking: "Opening a conversation",
    invoked: "Opened a conversation",
  })
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

interface ImageSource {
  readonly content: string;
  readonly attachments: ReadonlyArray<typeof AttachmentSummary.Encoded>;
}

const sourceImageIds = ({ content, attachments }: ImageSource) => [
  ...imageTagAssetIds(content),
  ...Array.filterMap(attachments, ({ assetId, mediaCategory }) =>
    Option.liftPredicate(assetId, () => mediaCategory === "image"),
  ),
];

export const readConversationImageIds = ({
  content,
  attachments,
  messages,
}: Tool.SuccessEncoded<typeof ReadConversation>) =>
  Array.flatMap([...Array.reverse(messages), { content, attachments }], sourceImageIds);
