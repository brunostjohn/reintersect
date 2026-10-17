import { Schema } from "effect";
import {
  ReintersectApiInvalidRequestError,
  ReintersectApiRateLimitExceededError,
} from "#errors/request";
import {
  ReintersectApiInternalServerError,
  ReintersectApiServiceUnavailableError,
  ReintersectApiUnknownError,
} from "#errors/service";
import {
  ReintersectAppBundleInvalidError,
  ReintersectAppDeployTargetForbiddenError,
  ReintersectAppEnvVarLimitError,
  ReintersectAppEnvVarNotFoundError,
  ReintersectAppIconInvalidError,
  ReintersectAppManifestInvalidError,
  ReintersectAppOidcTokenInvalidError,
  ReintersectAppOidcUntrustedError,
  ReintersectAppPatternInvalidError,
} from "./deployErrors";
import {
  ReintersectAppInstallNotFoundError,
  ReintersectAppInstallRevokedError,
  ReintersectAppNotFoundError,
} from "./errors";
import { ReintersectAppOAuthError } from "./errorUnions";

const base = Schema.Union(
  ReintersectApiInvalidRequestError,
  ReintersectApiInternalServerError,
  ReintersectApiServiceUnavailableError,
  ReintersectApiUnknownError,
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
export const ReintersectAppIconsUploadError = Schema.Union(
  base,
  ReintersectAppNotFoundError,
  ReintersectAppIconInvalidError,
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
