import { Schema } from "effect";

export const GithubRepositoriesAppOperation = Schema.Literal(
  "findInstallation",
  "mintToken",
  "revokeToken",
  "createRepository",
  "repositoryExists",
  "setRepositoryVariable",
);
export type GithubRepositoriesAppOperation = typeof GithubRepositoriesAppOperation.Type;

export class GithubRepositoriesAppNotConfiguredError extends Schema.TaggedError<GithubRepositoriesAppNotConfiguredError>()(
  "GithubRepositoriesAppNotConfiguredError",
  { message: Schema.String },
) {}

export class GithubRepositoriesAppNotInstalledError extends Schema.TaggedError<GithubRepositoriesAppNotInstalledError>()(
  "GithubRepositoriesAppNotInstalledError",
  { owner: Schema.String, message: Schema.String },
) {}

export class GithubRepositoriesAppSuspendedError extends Schema.TaggedError<GithubRepositoriesAppSuspendedError>()(
  "GithubRepositoriesAppSuspendedError",
  { owner: Schema.String, message: Schema.String },
) {}

export class GithubRepositoriesAppPermissionMissingError extends Schema.TaggedError<GithubRepositoriesAppPermissionMissingError>()(
  "GithubRepositoriesAppPermissionMissingError",
  { owner: Schema.String, missing: Schema.Array(Schema.String), message: Schema.String },
) {}

export class GithubRepositoryNameTakenError extends Schema.TaggedError<GithubRepositoryNameTakenError>()(
  "GithubRepositoryNameTakenError",
  { owner: Schema.String, name: Schema.String, message: Schema.String },
) {}

export class GithubRepositoriesAppRequestError extends Schema.TaggedError<GithubRepositoriesAppRequestError>()(
  "GithubRepositoriesAppRequestError",
  {
    operation: GithubRepositoriesAppOperation,
    status: Schema.optional(Schema.Int),
    retryable: Schema.Boolean,
    message: Schema.String,
  },
) {}

export const GithubRepositoriesInstallationFailure = Schema.Union(
  GithubRepositoriesAppNotConfiguredError,
  GithubRepositoriesAppNotInstalledError,
  GithubRepositoriesAppSuspendedError,
  GithubRepositoriesAppPermissionMissingError,
  GithubRepositoriesAppRequestError,
);
export type GithubRepositoriesInstallationFailure =
  typeof GithubRepositoriesInstallationFailure.Type;
