import type { Schema } from "effect";
import type { ReintersectApiErrorPathSchema, ReintersectApiValidationIssueSchema } from "./common";
import {
  circlesGetError,
  circlesListError,
  conversationsGetError,
  conversationsListError,
  filesGetError,
  filesUploadError,
  identityWhoamiError,
  repliesCreateError,
  repliesGetError,
  repliesListError,
  repliesListSubrepliesError,
  repliesUpdateError,
} from "./endpoints";
import {
  apiError,
  assetError,
  authenticationError,
  authorizationError,
  documentError,
  requestError,
  resourceError,
  serviceError,
} from "./unions";

/** Property/index path attached to an API error. */
export type ReintersectApiErrorPath = Schema.Schema.Type<typeof ReintersectApiErrorPathSchema>;
/** One sanitized request-validation issue. */
export type ReintersectApiValidationIssue = Schema.Schema.Type<
  typeof ReintersectApiValidationIssueSchema
>;

/** Runtime schema and union for API-key authentication errors. */
export const ReintersectApiAuthenticationError = authenticationError;
export type ReintersectApiAuthenticationError = Schema.Schema.Type<typeof authenticationError>;
/** Runtime schema and union for access and account-state errors. */
export const ReintersectApiAuthorizationError = authorizationError;
export type ReintersectApiAuthorizationError = Schema.Schema.Type<typeof authorizationError>;
/** Runtime schema and union for malformed request and rate-limit errors. */
export const ReintersectApiRequestError = requestError;
export type ReintersectApiRequestError = Schema.Schema.Type<typeof requestError>;
/** Runtime schema and union for missing or inaccessible resource errors. */
export const ReintersectApiResourceError = resourceError;
export type ReintersectApiResourceError = Schema.Schema.Type<typeof resourceError>;
/** Runtime schema and union for submitted-document errors. */
export const ReintersectApiDocumentError = documentError;
export type ReintersectApiDocumentError = Schema.Schema.Type<typeof documentError>;
/** Runtime schema and union for uploaded-asset errors. */
export const ReintersectApiAssetError = assetError;
export type ReintersectApiAssetError = Schema.Schema.Type<typeof assetError>;
/** Runtime schema and union for temporary or unexpected service errors. */
export const ReintersectApiServiceError = serviceError;
export type ReintersectApiServiceError = Schema.Schema.Type<typeof serviceError>;
/** Runtime schema and union for every modeled public API error. */
export const ReintersectApiError = apiError;
export type ReintersectApiError = Schema.Schema.Type<typeof apiError>;

/** Errors modeled by `identity.whoami`. */
export const ReintersectApiIdentityWhoamiError = identityWhoamiError;
export type ReintersectApiIdentityWhoamiError = Schema.Schema.Type<typeof identityWhoamiError>;
/** Errors modeled by `circles.list`. */
export const ReintersectApiCirclesListError = circlesListError;
export type ReintersectApiCirclesListError = Schema.Schema.Type<typeof circlesListError>;
/** Errors modeled by `circles.get`. */
export const ReintersectApiCirclesGetError = circlesGetError;
export type ReintersectApiCirclesGetError = Schema.Schema.Type<typeof circlesGetError>;
/** Errors modeled by `conversations.list`. */
export const ReintersectApiConversationsListError = conversationsListError;
export type ReintersectApiConversationsListError = Schema.Schema.Type<
  typeof conversationsListError
>;
/** Errors modeled by `conversations.get`. */
export const ReintersectApiConversationsGetError = conversationsGetError;
export type ReintersectApiConversationsGetError = Schema.Schema.Type<typeof conversationsGetError>;
/** Errors modeled by `replies.list`. */
export const ReintersectApiRepliesListError = repliesListError;
export type ReintersectApiRepliesListError = Schema.Schema.Type<typeof repliesListError>;
/** Errors modeled by `replies.listSubreplies`. */
export const ReintersectApiRepliesListSubrepliesError = repliesListSubrepliesError;
export type ReintersectApiRepliesListSubrepliesError = Schema.Schema.Type<
  typeof repliesListSubrepliesError
>;
/** Errors modeled by `replies.get`. */
export const ReintersectApiRepliesGetError = repliesGetError;
export type ReintersectApiRepliesGetError = Schema.Schema.Type<typeof repliesGetError>;
/** Errors modeled by `replies.create`. */
export const ReintersectApiRepliesCreateError = repliesCreateError;
export type ReintersectApiRepliesCreateError = Schema.Schema.Type<typeof repliesCreateError>;
/** Errors modeled by `replies.update`. */
export const ReintersectApiRepliesUpdateError = repliesUpdateError;
export type ReintersectApiRepliesUpdateError = Schema.Schema.Type<typeof repliesUpdateError>;
/** Errors modeled by internal asset uploads. */
export const ReintersectApiFilesUploadError = filesUploadError;
export type ReintersectApiFilesUploadError = Schema.Schema.Type<typeof filesUploadError>;
/** Errors modeled by `files.get`. */
export const ReintersectApiFilesGetError = filesGetError;
export type ReintersectApiFilesGetError = Schema.Schema.Type<typeof filesGetError>;
