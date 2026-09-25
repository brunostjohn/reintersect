import type { Schema } from "effect";
import type { ReintersectDocumentSchema, ReintersectJsonValueSchema } from "./documents";
import type {
  ReintersectCirclePageSchema,
  ReintersectCircleSchema,
  ReintersectConversationPageSchema,
  ReintersectConversationSchema,
  ReintersectConversationSummarySchema,
  ReintersectFileSchema,
  ReintersectFileUploadSchema,
  ReintersectIdentitySchema,
  ReintersectPublicAuthorKindSchema,
  ReintersectPublicAuthorSchema,
  ReintersectReplyPageSchema,
  ReintersectReplySchema,
} from "./dtos";
import type {
  ReintersectApiAccessSchema,
  ReintersectAppStreamIdSchema,
  ReintersectCircleIdSchema,
  ReintersectCircleSlugSchema,
  ReintersectConversationIdSchema,
  ReintersectCursorSchema,
  ReintersectFileIdSchema,
  ReintersectMemberIdSchema,
  ReintersectMentionTypeSchema,
  ReintersectReplyIdSchema,
  ReintersectUserIdSchema,
  ReintersectWorkspaceIdSchema,
} from "./primitives";
import type {
  ReintersectCirclePathSchema,
  ReintersectConversationPathSchema,
  ReintersectCreateReplyPayloadSchema,
  ReintersectFilePathSchema,
  ReintersectFileUploadPayloadSchema,
  ReintersectListUrlParamsSchema,
  ReintersectReplyPathSchema,
  ReintersectUpdateReplyPayloadSchema,
} from "./requests";
import type {
  ReintersectStreamErrorCodeSchema,
  ReintersectStreamErrorResponseSchema,
  ReintersectStreamEventPayloadSchema,
  ReintersectStreamEventResponseSchema,
} from "./streams";

/** A JSON-safe value accepted in a structured Reintersect document. */
export type ReintersectJsonValue =
  | null
  | boolean
  | number
  | string
  | ReadonlyArray<ReintersectJsonValue>
  | ReintersectJsonObject;
/** A JSON-safe object accepted in a structured Reintersect document. */
export interface ReintersectJsonObject {
  readonly [key: string]: ReintersectJsonValue;
}
/** Structured document input accepted by reply mutations. */
export interface ReintersectDocument extends ReintersectJsonObject {}

export type ReintersectDecodedJsonValue = Schema.Schema.Type<typeof ReintersectJsonValueSchema>;
export type ReintersectDecodedDocument = Schema.Schema.Type<typeof ReintersectDocumentSchema>;
/** Reintersect user ID. */
export type ReintersectUserId = Schema.Schema.Type<typeof ReintersectUserIdSchema>;
/** Workspace member ID. */
export type ReintersectMemberId = Schema.Schema.Type<typeof ReintersectMemberIdSchema>;
/** Workspace ID. */
export type ReintersectWorkspaceId = Schema.Schema.Type<typeof ReintersectWorkspaceIdSchema>;
/** Circle ID. */
export type ReintersectCircleId = Schema.Schema.Type<typeof ReintersectCircleIdSchema>;
/** Conversation ID. */
export type ReintersectConversationId = Schema.Schema.Type<typeof ReintersectConversationIdSchema>;
/** Reply ID. */
export type ReintersectReplyId = Schema.Schema.Type<typeof ReintersectReplyIdSchema>;
/** File ID. */
export type ReintersectFileId = Schema.Schema.Type<typeof ReintersectFileIdSchema>;
/** App stream ID. */
export type ReintersectAppStreamId = Schema.Schema.Type<typeof ReintersectAppStreamIdSchema>;
/** Database-ID cursor returned by a list operation. */
export type ReintersectCursor = Schema.Schema.Type<typeof ReintersectCursorSchema>;
/** Exact, case-sensitive circle slug. */
export type ReintersectCircleSlug = Schema.Schema.Type<typeof ReintersectCircleSlugSchema>;
/** Access level granted to an API key. */
export type ReintersectApiAccess = Schema.Schema.Type<typeof ReintersectApiAccessSchema>;
export type ReintersectMentionType = Schema.Schema.Type<typeof ReintersectMentionTypeSchema>;

/** Kind of actor that authored a conversation or reply. */
export type ReintersectPublicAuthorKind = Schema.Schema.Type<
  typeof ReintersectPublicAuthorKindSchema
>;
/** Public author details embedded in conversations and replies. */
export type ReintersectPublicAuthor = Schema.Schema.Type<typeof ReintersectPublicAuthorSchema>;
/** Identity and access attached to the current API key. */
export type ReintersectIdentity = Schema.Schema.Type<typeof ReintersectIdentitySchema>;
/** Circle visible to the current API key. */
export type ReintersectCircle = Schema.Schema.Type<typeof ReintersectCircleSchema>;
/** Conversation returned by list operations. */
export type ReintersectConversationSummary = Schema.Schema.Type<
  typeof ReintersectConversationSummarySchema
>;
/** Conversation with its full content document. */
export type ReintersectConversation = Schema.Schema.Type<typeof ReintersectConversationSchema>;
/** Reply or subreply. */
export type ReintersectReply = Schema.Schema.Type<typeof ReintersectReplySchema>;
/** File metadata with a short-lived download URL. */
export type ReintersectFile = Schema.Schema.Type<typeof ReintersectFileSchema>;
export type ReintersectFileUpload = Schema.Schema.Type<typeof ReintersectFileUploadSchema>;
/** Cursor-paginated page of circles. */
export type ReintersectCirclePage = Schema.Schema.Type<typeof ReintersectCirclePageSchema>;
/** Cursor-paginated page of conversation summaries. */
export type ReintersectConversationPage = Schema.Schema.Type<
  typeof ReintersectConversationPageSchema
>;
/** Cursor-paginated page of replies. */
export type ReintersectReplyPage = Schema.Schema.Type<typeof ReintersectReplyPageSchema>;

export type ReintersectListUrlParams = Schema.Schema.Type<typeof ReintersectListUrlParamsSchema>;
export type ReintersectCirclePath = Schema.Schema.Type<typeof ReintersectCirclePathSchema>;
export type ReintersectConversationPath = Schema.Schema.Type<
  typeof ReintersectConversationPathSchema
>;
export type ReintersectReplyPath = Schema.Schema.Type<typeof ReintersectReplyPathSchema>;
export type ReintersectFilePath = Schema.Schema.Type<typeof ReintersectFilePathSchema>;
export type ReintersectCreateReplyPayload = Schema.Schema.Type<
  typeof ReintersectCreateReplyPayloadSchema
>;
export type ReintersectUpdateReplyPayload = Schema.Schema.Type<
  typeof ReintersectUpdateReplyPayloadSchema
>;
export type ReintersectFileUploadPayload = Schema.Schema.Type<
  typeof ReintersectFileUploadPayloadSchema
>;

/** One event posted to an app stream webhook URL. */
export type ReintersectStreamEventPayload = Schema.Schema.Type<
  typeof ReintersectStreamEventPayloadSchema
>;
/** Response to an accepted app stream event. */
export type ReintersectStreamEventResponse = Schema.Schema.Type<
  typeof ReintersectStreamEventResponseSchema
>;
/** Reason an app stream event was rejected. */
export type ReintersectStreamErrorCode = Schema.Schema.Type<
  typeof ReintersectStreamErrorCodeSchema
>;
/** Response to a rejected app stream event. */
export type ReintersectStreamErrorResponse = Schema.Schema.Type<
  typeof ReintersectStreamErrorResponseSchema
>;
