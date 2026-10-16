import { Schema } from "effect";
import {
  ReintersectApiCircleMentionUnavailableError,
  ReintersectApiInvalidAssetReferenceError,
  ReintersectApiInvalidDocumentError,
  ReintersectApiInvalidEmojiNameError,
  ReintersectApiMentionUnavailableError,
  ReintersectApiUnsafeLinkError,
} from "#errors/document";
import {
  ReintersectApiInvalidCursorError,
  ReintersectApiInvalidRequestError,
  ReintersectApiRateLimitExceededError,
} from "#errors/request";
import {
  ReintersectApiConversationNotFoundError,
  ReintersectApiReplyNestingLimitError,
  ReintersectApiReplyNotFoundError,
} from "#errors/resource";
import {
  ReintersectApiInternalServerError,
  ReintersectApiServiceUnavailableError,
  ReintersectApiUnknownError,
} from "#errors/service";
import { ReintersectApiRepliesCreateError } from "#errors/types";
import {
  ReintersectAppBundleInvalidError,
  ReintersectAppDeployTargetForbiddenError,
  ReintersectAppEnvVarLimitError,
  ReintersectAppEnvVarNotFoundError,
  ReintersectAppManifestInvalidError,
  ReintersectAppOAuthInvalidClientError,
  ReintersectAppOAuthInvalidGrantError,
  ReintersectAppOidcTokenInvalidError,
  ReintersectAppOidcUntrustedError,
  ReintersectAppPatternInvalidError,
} from "./deployErrors";
import {
  ReintersectAppBlockFinalError,
  ReintersectAppBlockNotFoundError,
  ReintersectAppBlockPropsInvalidError,
  ReintersectAppBlockStateInvalidError,
  ReintersectAppBlockTypeUnknownError,
  ReintersectAppBlockVersionConflictError,
  ReintersectAppInstallNotFoundError,
  ReintersectAppInstallRevokedError,
  ReintersectAppInteractionExpiredError,
  ReintersectAppInteractionPendingError,
  ReintersectAppInvocationBlockMismatchError,
  ReintersectAppInvocationClosedError,
  ReintersectAppInvocationUpdateRateLimitedError,
  ReintersectAppInvocationVisibilityMismatchError,
  ReintersectAppMemberNotFoundError,
  ReintersectAppNotFoundError,
  ReintersectAppReferenceKindUnknownError,
  ReintersectAppResponseInvalidError,
  ReintersectAppScopeMissingError,
  ReintersectAppTokenInvalidError,
  ReintersectAppTokenMissingError,
} from "./errors";
import { ReintersectAppCircleNotFoundError } from "./knowledgeErrors";

const base = Schema.Union(
  ReintersectApiInvalidRequestError,
  ReintersectApiInternalServerError,
  ReintersectApiServiceUnavailableError,
  ReintersectApiUnknownError,
);

export const ReintersectAppAuthenticationError = Schema.Union(
  ReintersectAppTokenMissingError,
  ReintersectAppTokenInvalidError,
  ReintersectAppInteractionExpiredError,
  ReintersectAppInstallRevokedError,
);

export const ReintersectAppBlockError = Schema.Union(
  ReintersectAppBlockNotFoundError,
  ReintersectAppBlockTypeUnknownError,
  ReintersectAppBlockPropsInvalidError,
  ReintersectAppBlockStateInvalidError,
  ReintersectAppBlockVersionConflictError,
  ReintersectAppBlockFinalError,
);

export const ReintersectAppResourceError = Schema.Union(
  ReintersectAppNotFoundError,
  ReintersectAppInstallNotFoundError,
  ReintersectAppMemberNotFoundError,
  ReintersectAppReferenceKindUnknownError,
);

export const ReintersectAppDeployError = Schema.Union(
  ReintersectAppNotFoundError,
  ReintersectAppManifestInvalidError,
  ReintersectAppPatternInvalidError,
  ReintersectAppBundleInvalidError,
  ReintersectAppOidcTokenInvalidError,
  ReintersectAppOidcUntrustedError,
  ReintersectAppDeployTargetForbiddenError,
);

export const ReintersectAppOAuthError = Schema.Union(
  ReintersectAppOAuthInvalidClientError,
  ReintersectAppOAuthInvalidGrantError,
);

export const ReintersectAppMiddlewareErrorSchema = Schema.Union(
  ReintersectAppAuthenticationError,
  ReintersectApiRateLimitExceededError,
  ReintersectApiServiceUnavailableError,
);

export const ReintersectAppDeveloperMiddlewareErrorSchema = Schema.Union(
  ReintersectAppTokenMissingError,
  ReintersectAppTokenInvalidError,
  ReintersectApiRateLimitExceededError,
  ReintersectApiServiceUnavailableError,
);

export const ReintersectAppClientMiddlewareErrorSchema = Schema.Union(
  ReintersectAppOAuthInvalidClientError,
  ReintersectApiRateLimitExceededError,
  ReintersectApiServiceUnavailableError,
);

const blockWrite = Schema.Union(
  base,
  ReintersectAppScopeMissingError,
  ReintersectAppBlockNotFoundError,
  ReintersectAppBlockStateInvalidError,
  ReintersectAppBlockVersionConflictError,
  ReintersectAppBlockFinalError,
  ReintersectAppResponseInvalidError,
);

export const ReintersectAppBlocksInsertError = Schema.Union(
  base,
  ReintersectAppScopeMissingError,
  ReintersectAppBlockTypeUnknownError,
  ReintersectAppBlockPropsInvalidError,
  ReintersectAppResponseInvalidError,
  ReintersectApiConversationNotFoundError,
  ReintersectApiReplyNotFoundError,
  ReintersectApiReplyNestingLimitError,
  ReintersectAppCircleNotFoundError,
);
export const ReintersectAppBlocksGetError = Schema.Union(base, ReintersectAppBlockNotFoundError);
export const ReintersectAppBlocksUpdateError = blockWrite;
export const ReintersectAppBlocksReplaceStateError = blockWrite;
export const ReintersectAppBlocksRevalidateError = Schema.Union(
  base,
  ReintersectAppBlockNotFoundError,
  ReintersectAppBlockFinalError,
  ReintersectAppBlockStateInvalidError,
  ReintersectAppBlockVersionConflictError,
  ReintersectAppResponseInvalidError,
);
export const ReintersectAppRepliesCreateError = Schema.Union(
  ReintersectApiRepliesCreateError,
  ReintersectAppCircleNotFoundError,
  ReintersectAppScopeMissingError,
);
export const ReintersectAppInvocationsRespondError = Schema.Union(
  base,
  ReintersectApiInvalidDocumentError,
  ReintersectApiMentionUnavailableError,
  ReintersectApiCircleMentionUnavailableError,
  ReintersectApiInvalidEmojiNameError,
  ReintersectApiUnsafeLinkError,
  ReintersectApiInvalidAssetReferenceError,
  ReintersectAppInteractionExpiredError,
  ReintersectAppBlockTypeUnknownError,
  ReintersectAppBlockPropsInvalidError,
  ReintersectAppResponseInvalidError,
);
export const ReintersectAppInvocationsUpdateError = Schema.Union(
  ReintersectAppInvocationsRespondError,
  ReintersectAppInteractionPendingError,
  ReintersectAppInvocationClosedError,
  ReintersectAppInvocationUpdateRateLimitedError,
  ReintersectAppInvocationVisibilityMismatchError,
  ReintersectAppInvocationBlockMismatchError,
  ReintersectAppBlockFinalError,
  ReintersectAppBlockVersionConflictError,
);
export const ReintersectAppBlocksQueryError = Schema.Union(
  base,
  ReintersectApiInvalidCursorError,
  ReintersectAppBlockTypeUnknownError,
);
export const ReintersectAppBlocksUpdateWhereError = Schema.Union(
  base,
  ReintersectAppScopeMissingError,
  ReintersectAppBlockTypeUnknownError,
  ReintersectAppBlockStateInvalidError,
);
export const ReintersectAppReferencesRevalidateError = Schema.Union(
  base,
  ReintersectAppScopeMissingError,
  ReintersectAppReferenceKindUnknownError,
);
export const ReintersectAppReferencesPushError = Schema.Union(
  base,
  ReintersectAppScopeMissingError,
  ReintersectAppReferenceKindUnknownError,
);
export const ReintersectAppNotificationsSendError = Schema.Union(
  base,
  ReintersectAppScopeMissingError,
  ReintersectAppMemberNotFoundError,
  ReintersectApiRateLimitExceededError,
);
export const ReintersectAppOAuthTokenError = Schema.Union(
  base,
  ReintersectAppOAuthError,
  ReintersectApiRateLimitExceededError,
);
export const ReintersectAppInstallsCreateAccessTokenError = Schema.Union(
  base,
  ReintersectAppInstallNotFoundError,
  ReintersectAppInstallRevokedError,
  ReintersectApiRateLimitExceededError,
);
export const ReintersectAppDeployTokensExchangeError = Schema.Union(
  base,
  ReintersectAppNotFoundError,
  ReintersectAppOidcTokenInvalidError,
  ReintersectAppOidcUntrustedError,
  ReintersectApiRateLimitExceededError,
);
export const ReintersectAppManifestsSyncError = Schema.Union(
  base,
  ReintersectAppNotFoundError,
  ReintersectAppDeployTargetForbiddenError,
  ReintersectAppManifestInvalidError,
  ReintersectAppPatternInvalidError,
);
export const ReintersectAppVersionsUploadError = Schema.Union(
  ReintersectAppManifestsSyncError,
  ReintersectAppBundleInvalidError,
);
export const ReintersectAppEnvListError = Schema.Union(base, ReintersectAppNotFoundError);
export const ReintersectAppEnvSetError = Schema.Union(
  base,
  ReintersectAppNotFoundError,
  ReintersectAppDeployTargetForbiddenError,
  ReintersectAppEnvVarLimitError,
);
export const ReintersectAppEnvRemoveError = Schema.Union(
  base,
  ReintersectAppNotFoundError,
  ReintersectAppDeployTargetForbiddenError,
  ReintersectAppEnvVarNotFoundError,
);
