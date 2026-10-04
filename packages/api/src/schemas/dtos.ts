import { Schema } from "effect";
import { ReintersectDocumentSchema } from "./documents";
import {
  ReintersectApiAccessSchema,
  ReintersectAppStreamIdSchema,
  ReintersectCircleDescriptionSchema,
  ReintersectCircleIdSchema,
  ReintersectCircleSlugSchema,
  ReintersectConversationIdSchema,
  ReintersectCursorSchema,
  ReintersectDateSchema,
  ReintersectFileIdSchema,
  ReintersectHttpUrlSchema,
  ReintersectMemberIdSchema,
  ReintersectMimeTypeSchema,
  ReintersectNonBlankStringSchema,
  ReintersectNonNegativeIntegerSchema,
  ReintersectReplyIdSchema,
  ReintersectUserIdSchema,
  ReintersectWorkspaceIdSchema,
} from "./primitives";

/** Schema for the kind of actor that authored a conversation or reply. */
export const ReintersectPublicAuthorKindSchema = Schema.Literal(
  "member",
  "app",
  "imported",
  "agent",
  "external",
);

/** Schema for public author details embedded in conversations and replies. */
export const ReintersectPublicAuthorSchema = Schema.Struct({
  id: ReintersectMemberIdSchema.annotations({
    description: "Actor ID. For people it equals the workspace member ID.",
  }),
  kind: ReintersectPublicAuthorKindSchema,
  displayName: ReintersectNonBlankStringSchema,
  avatarUrl: Schema.NullOr(ReintersectHttpUrlSchema),
  appStream: Schema.NullOr(
    Schema.Struct({
      id: ReintersectAppStreamIdSchema,
      name: ReintersectNonBlankStringSchema,
    }),
  ),
  workspaceName: Schema.optional(
    ReintersectNonBlankStringSchema.annotations({
      description:
        "For external authors, the organisation they wrote from: another Reintersect workspace or a connected Slack workspace.",
    }),
  ),
});

/** Schema for the identity and access attached to the current API key. */
export const ReintersectIdentitySchema = Schema.Struct({
  userId: ReintersectUserIdSchema,
  memberId: ReintersectMemberIdSchema,
  workspaceId: ReintersectWorkspaceIdSchema,
  access: ReintersectApiAccessSchema,
});

/** Schema for a circle visible to the current API key. */
export const ReintersectCircleSchema = Schema.Struct({
  id: ReintersectCircleIdSchema,
  name: ReintersectNonBlankStringSchema,
  description: Schema.NullOr(ReintersectCircleDescriptionSchema),
  emoji: Schema.String,
  slug: ReintersectCircleSlugSchema,
  imageUrl: Schema.NullOr(ReintersectHttpUrlSchema),
});

/** Schema for a conversation returned by list operations. */
export const ReintersectConversationSummarySchema = Schema.Struct({
  id: ReintersectConversationIdSchema,
  circleId: ReintersectCircleIdSchema,
  title: ReintersectDocumentSchema,
  author: ReintersectPublicAuthorSchema,
  replyCount: ReintersectNonNegativeIntegerSchema,
  createdAt: ReintersectDateSchema,
  updatedAt: ReintersectDateSchema,
});

/** Schema for a conversation with its full content document. */
export const ReintersectConversationSchema = Schema.Struct({
  ...ReintersectConversationSummarySchema.fields,
  content: ReintersectDocumentSchema,
});

/** Schema for a reply or subreply. */
export const ReintersectReplySchema = Schema.Struct({
  id: ReintersectReplyIdSchema,
  conversationId: ReintersectConversationIdSchema,
  parentReplyId: Schema.NullOr(ReintersectReplyIdSchema),
  content: ReintersectDocumentSchema,
  author: ReintersectPublicAuthorSchema,
  createdAt: ReintersectDateSchema,
  updatedAt: ReintersectDateSchema,
});

export const ReintersectFileUploadSchema = Schema.Struct({
  id: ReintersectFileIdSchema,
  name: ReintersectNonBlankStringSchema,
  mimeType: ReintersectMimeTypeSchema,
  size: ReintersectNonNegativeIntegerSchema,
});

/** Schema for file metadata with a short-lived download URL. */
export const ReintersectFileSchema = Schema.Struct({
  ...ReintersectFileUploadSchema.fields,
  downloadUrl: ReintersectHttpUrlSchema,
  downloadUrlExpiresAt: ReintersectDateSchema,
});

const page = <Item extends Schema.Schema.Any>(item: Item) =>
  Schema.Struct({
    items: Schema.Array(item),
    nextCursor: Schema.NullOr(ReintersectCursorSchema),
  });

/** Schema for a cursor-paginated page of circles. */
export const ReintersectCirclePageSchema = page(ReintersectCircleSchema);
/** Schema for a cursor-paginated page of conversation summaries. */
export const ReintersectConversationPageSchema = page(ReintersectConversationSummarySchema);
/** Schema for a cursor-paginated page of replies. */
export const ReintersectReplyPageSchema = page(ReintersectReplySchema);
