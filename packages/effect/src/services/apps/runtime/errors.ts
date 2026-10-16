import { Schema } from "effect";

export const AppRuntimeCloudflareOperation = Schema.Literal(
  "putBundle",
  "getBundle",
  "putScript",
  "deleteScripts",
);
export type AppRuntimeCloudflareOperation = typeof AppRuntimeCloudflareOperation.Type;

export const AppRuntimeCloudflareFailure = Schema.Literal(
  "Unauthorized",
  "Forbidden",
  "NotFound",
  "RateLimited",
  "Unavailable",
  "Rejected",
  "Unreachable",
);
export type AppRuntimeCloudflareFailure = typeof AppRuntimeCloudflareFailure.Type;

export class AppRuntimeCloudflareError extends Schema.TaggedError<AppRuntimeCloudflareError>()(
  "AppRuntimeCloudflareError",
  {
    operation: AppRuntimeCloudflareOperation,
    reason: AppRuntimeCloudflareFailure,
    status: Schema.NullOr(Schema.Number),
  },
) {}

export class AppRuntimeConfigurationError extends Schema.TaggedError<AppRuntimeConfigurationError>()(
  "AppRuntimeConfigurationError",
  { variable: Schema.Literal("CLOUDFLARE_APPS_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID") },
) {}

export class AppBundleNotFoundError extends Schema.TaggedError<AppBundleNotFoundError>()(
  "AppBundleNotFoundError",
  { bundleSha: Schema.String },
) {}

export class AppBundleInvalidError extends Schema.TaggedError<AppBundleInvalidError>()(
  "AppBundleInvalidError",
  { reason: Schema.Literal("Empty", "TooLarge", "DigestMismatch") },
) {}

export class AppVersionNotDeployableError extends Schema.TaggedError<AppVersionNotDeployableError>()(
  "AppVersionNotDeployableError",
  {
    versionId: Schema.String,
    reason: Schema.Literal("NotFound", "NotHosted", "Archived", "Preview", "MissingBundle"),
  },
) {}

export class AppRuntimeEnvUnavailableError extends Schema.TaggedError<AppRuntimeEnvUnavailableError>()(
  "AppRuntimeEnvUnavailableError",
  { appId: Schema.String, reason: Schema.Literal("MissingSigningKey", "Unreadable") },
) {}
