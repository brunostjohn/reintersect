import { Schema } from "effect";
import { ReintersectDocumentSchema } from "./documents";
import {
  ReintersectApiAccessSchema,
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
import { reintersectApiStrictAnnotations } from "./strict";

/** Schema for public author details embedded in conversations and replies. */
export const ReintersectPublicAuthorSchema = Schema.Struct({
  id: ReintersectMemberIdSchema,
  displayName: ReintersectNonBlankStringSchema,
  avatarUrl: Schema.NullOr(ReintersectHttpUrlSchema),
}).annotations(reintersectApiStrictAnnotations);

/** Schema for the identity and access attached to the current API key. */
export const ReintersectIdentitySchema = Schema.Struct({
  userId: ReintersectUserIdSchema,
  memberId: ReintersectMemberIdSchema,
  workspaceId: ReintersectWorkspaceIdSchema,
  access: ReintersectApiAccessSchema,
}).annotations(reintersectApiStrictAnnotations);

/** Schema for a circle visible to the current API key. */
export const ReintersectCircleSchema = Schema.Struct({
  id: ReintersectCircleIdSchema,
  name: ReintersectNonBlankStringSchema,
  emoji: Schema.String,
  slug: ReintersectCircleSlugSchema,
  imageUrl: Schema.NullOr(ReintersectHttpUrlSchema),
}).annotations(reintersectApiStrictAnnotations);

/** Schema for a conversation returned by list operations. */
export const ReintersectConversationSummarySchema = Schema.Struct({
  id: ReintersectConversationIdSchema,
  circleId: ReintersectCircleIdSchema,
  title: ReintersectDocumentSchema,
  author: ReintersectPublicAuthorSchema,
  replyCount: ReintersectNonNegativeIntegerSchema,
  createdAt: ReintersectDateSchema,
  updatedAt: ReintersectDateSchema,
}).annotations(reintersectApiStrictAnnotations);

/** Schema for a conversation with its full content document. */
export const ReintersectConversationSchema = Schema.Struct({
  ...ReintersectConversationSummarySchema.fields,
  content: ReintersectDocumentSchema,
}).annotations(reintersectApiStrictAnnotations);

/** Schema for a reply or subreply. */
export const ReintersectReplySchema = Schema.Struct({
  id: ReintersectReplyIdSchema,
  conversationId: ReintersectConversationIdSchema,
  parentReplyId: Schema.NullOr(ReintersectReplyIdSchema),
  content: ReintersectDocumentSchema,
  author: ReintersectPublicAuthorSchema,
  createdAt: ReintersectDateSchema,
  updatedAt: ReintersectDateSchema,
}).annotations(reintersectApiStrictAnnotations);

export const ReintersectFileUploadSchema = Schema.Struct({
  id: ReintersectFileIdSchema,
  name: ReintersectNonBlankStringSchema,
  mimeType: ReintersectMimeTypeSchema,
  size: ReintersectNonNegativeIntegerSchema,
}).annotations(reintersectApiStrictAnnotations);

/** Schema for file metadata with a short-lived download URL. */
export const ReintersectFileSchema = Schema.Struct({
  ...ReintersectFileUploadSchema.fields,
  downloadUrl: ReintersectHttpUrlSchema,
  downloadUrlExpiresAt: ReintersectDateSchema,
}).annotations(reintersectApiStrictAnnotations);

const page = <Item extends Schema.Schema.Any>(item: Item) =>
  Schema.Struct({
    items: Schema.Array(item),
    nextCursor: Schema.NullOr(ReintersectCursorSchema),
  }).annotations(reintersectApiStrictAnnotations);

/** Schema for a cursor-paginated page of circles. */
export const ReintersectCirclePageSchema = page(ReintersectCircleSchema);
/** Schema for a cursor-paginated page of conversation summaries. */
export const ReintersectConversationPageSchema = page(ReintersectConversationSummarySchema);
/** Schema for a cursor-paginated page of replies. */
export const ReintersectReplyPageSchema = page(ReintersectReplySchema);
