import { Schema } from "effect";

export class AppsDisabledError extends Schema.TaggedError<AppsDisabledError>()(
  "AppsDisabledError",
  {},
) {}

export class AppNotFoundError extends Schema.TaggedError<AppNotFoundError>()("AppNotFoundError", {
  appId: Schema.String,
}) {}

export class AppArchivedError extends Schema.TaggedError<AppArchivedError>()("AppArchivedError", {
  appId: Schema.String,
}) {}

export class AppSlugUnavailableError extends Schema.TaggedError<AppSlugUnavailableError>()(
  "AppSlugUnavailableError",
  { slug: Schema.String, reason: Schema.Literal("taken", "reserved") },
) {}

export const AppRegistryLimitResource = Schema.Literal("envVars", "domains", "githubTrusts");

export class AppRegistryLimitError extends Schema.TaggedError<AppRegistryLimitError>()(
  "AppRegistryLimitError",
  { resource: AppRegistryLimitResource, limit: Schema.Int },
) {}

export class AppEnvVarNotFoundError extends Schema.TaggedError<AppEnvVarNotFoundError>()(
  "AppEnvVarNotFoundError",
  { key: Schema.String },
) {}

export class AppDomainNotAllowedError extends Schema.TaggedError<AppDomainNotAllowedError>()(
  "AppDomainNotAllowedError",
  { domain: Schema.String, reason: Schema.Literal("public-suffix", "reserved", "duplicate") },
) {}

export class AppDomainNotFoundError extends Schema.TaggedError<AppDomainNotFoundError>()(
  "AppDomainNotFoundError",
  { domainId: Schema.String },
) {}

export class AppDomainLookupFailedError extends Schema.TaggedError<AppDomainLookupFailedError>()(
  "AppDomainLookupFailedError",
  { domain: Schema.String },
) {}

export class AppGithubRepositoryNotFoundError extends Schema.TaggedError<AppGithubRepositoryNotFoundError>()(
  "AppGithubRepositoryNotFoundError",
  { repository: Schema.String },
) {}

export class AppGithubRepositoryUnverifiedError extends Schema.TaggedError<AppGithubRepositoryUnverifiedError>()(
  "AppGithubRepositoryUnverifiedError",
  { repository: Schema.String },
) {}

export class AppGithubUnavailableError extends Schema.TaggedError<AppGithubUnavailableError>()(
  "AppGithubUnavailableError",
  {},
) {}

export class AppGithubTrustNotFoundError extends Schema.TaggedError<AppGithubTrustNotFoundError>()(
  "AppGithubTrustNotFoundError",
  { trustId: Schema.String },
) {}

export class AppSecretStorageError extends Schema.TaggedError<AppSecretStorageError>()(
  "AppSecretStorageError",
  { operation: Schema.Literal("seal", "open") },
) {}

export class AppNotHostedError extends Schema.TaggedError<AppNotHostedError>()(
  "AppNotHostedError",
  { appId: Schema.String },
) {}

export class AppDeliveryNotFoundError extends Schema.TaggedError<AppDeliveryNotFoundError>()(
  "AppDeliveryNotFoundError",
  { deliveryId: Schema.String },
) {}

export class AppDeliveryNotReplayableError extends Schema.TaggedError<AppDeliveryNotReplayableError>()(
  "AppDeliveryNotReplayableError",
  { deliveryId: Schema.String },
) {}

export class AppRuntimeLogsUnavailableError extends Schema.TaggedError<AppRuntimeLogsUnavailableError>()(
  "AppRuntimeLogsUnavailableError",
  {},
) {}

export class AppRollbackFailedError extends Schema.TaggedError<AppRollbackFailedError>()(
  "AppRollbackFailedError",
  { versionId: Schema.String },
) {}

export class AppIconRejectedError extends Schema.TaggedError<AppIconRejectedError>()(
  "AppIconRejectedError",
  {},
) {}

export class AppIconUploadFailedError extends Schema.TaggedError<AppIconUploadFailedError>()(
  "AppIconUploadFailedError",
  {},
) {}

export class AppIconSetInCodeError extends Schema.TaggedError<AppIconSetInCodeError>()(
  "AppIconSetInCodeError",
  { appId: Schema.String },
) {}

export const AppManifestOwnedField = Schema.Literal("name", "description", "endpointUrl");

export class AppFieldManagedByManifestError extends Schema.TaggedError<AppFieldManagedByManifestError>()(
  "AppFieldManagedByManifestError",
  { appId: Schema.String, fields: Schema.Array(AppManifestOwnedField) },
) {}

export class AppMcpHostUnverifiedError extends Schema.TaggedError<AppMcpHostUnverifiedError>()(
  "AppMcpHostUnverifiedError",
  { appId: Schema.String },
) {}

export class AppSourceNotFoundError extends Schema.TaggedError<AppSourceNotFoundError>()(
  "AppSourceNotFoundError",
  { appId: Schema.String },
) {}

export class AppSourceMoveUnavailableError extends Schema.TaggedError<AppSourceMoveUnavailableError>()(
  "AppSourceMoveUnavailableError",
  { appId: Schema.String },
) {}
