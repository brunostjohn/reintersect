import { Schema } from "effect";

const CliCommandSchema = Schema.Literal("check", "deploy");

export class DeployInputInvalidError extends Schema.TaggedError<DeployInputInvalidError>()(
  "DeployInputInvalidError",
  { input: Schema.Literal("app-id", "preview", "base-url", "comment") },
) {}

export class ProductionDeployNotAllowedError extends Schema.TaggedError<ProductionDeployNotAllowedError>()(
  "ProductionDeployNotAllowedError",
  { eventName: Schema.String },
) {}

export class OidcTokenUnavailableError extends Schema.TaggedError<OidcTokenUnavailableError>()(
  "OidcTokenUnavailableError",
  { detail: Schema.String },
) {}

export class OidcTokenRejectedError extends Schema.TaggedError<OidcTokenRejectedError>()(
  "OidcTokenRejectedError",
  { detail: Schema.String },
) {}

export class RepositoryUntrustedError extends Schema.TaggedError<RepositoryUntrustedError>()(
  "RepositoryUntrustedError",
  { appId: Schema.String, repository: Schema.String },
) {}

export class DeployTokenExchangeFailedError extends Schema.TaggedError<DeployTokenExchangeFailedError>()(
  "DeployTokenExchangeFailedError",
  { baseUrl: Schema.String, detail: Schema.String },
) {}

export class ReintersectCliNotFoundError extends Schema.TaggedError<ReintersectCliNotFoundError>()(
  "ReintersectCliNotFoundError",
  { directory: Schema.String },
) {}

export class ReintersectCliSpawnError extends Schema.TaggedError<ReintersectCliSpawnError>()(
  "ReintersectCliSpawnError",
  { detail: Schema.String },
) {}

export class ReintersectCliFailedError extends Schema.TaggedError<ReintersectCliFailedError>()(
  "ReintersectCliFailedError",
  { command: CliCommandSchema, exitCode: Schema.Int },
) {}

export class ReintersectCliOutputInvalidError extends Schema.TaggedError<ReintersectCliOutputInvalidError>()(
  "ReintersectCliOutputInvalidError",
  { command: CliCommandSchema },
) {}

export class CheckFailedError extends Schema.TaggedError<CheckFailedError>()("CheckFailedError", {
  errors: Schema.Int,
}) {}

export class CheckAbortedError extends Schema.TaggedError<CheckAbortedError>()(
  "CheckAbortedError",
  { tag: Schema.String, detail: Schema.String },
) {}

export class PreviewOnlyDeployError extends Schema.TaggedError<PreviewOnlyDeployError>()(
  "PreviewOnlyDeployError",
  {},
) {}

export class DeployRejectedError extends Schema.TaggedError<DeployRejectedError>()(
  "DeployRejectedError",
  { tag: Schema.String, detail: Schema.String },
) {}

export class IssueCommentError extends Schema.TaggedError<IssueCommentError>()(
  "IssueCommentError",
  { detail: Schema.String },
) {}
