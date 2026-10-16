import { Schema } from "effect";
import { ReintersectApiRateLimitExceededError } from "#errors/request";
import { ReintersectApiServiceUnavailableError } from "#errors/service";
import {
  ReintersectAppBundleInvalidError,
  ReintersectAppDeployTargetForbiddenError,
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
  ReintersectAppMemberNotFoundError,
  ReintersectAppNotFoundError,
  ReintersectAppReferenceKindUnknownError,
  ReintersectAppTokenInvalidError,
  ReintersectAppTokenMissingError,
} from "./errors";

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
