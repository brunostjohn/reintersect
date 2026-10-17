import { Schema } from "effect";

export const HostedRepositoryStatusSchema = Schema.Literal("Active", "Moving", "Moved", "Retired");

export const HostedRepositoryProviderSchema = Schema.Literal("CodeStorage", "GitHub");

export const GithubRepositoryUnavailableReason = Schema.Literal(
  "not-configured",
  "not-connected",
  "not-organization",
  "other-organization",
  "app-not-installed",
  "suspended",
  "missing-permission",
  "selected-repositories",
  "unavailable",
);
export type GithubRepositoryUnavailableReason = typeof GithubRepositoryUnavailableReason.Type;

export const HostedRepositoryMoveRefusal = Schema.Literal("already-on-github", "not-active");
export type HostedRepositoryMoveRefusal = typeof HostedRepositoryMoveRefusal.Type;

export class HostedRepositoryNotFoundError extends Schema.TaggedError<HostedRepositoryNotFoundError>()(
  "HostedRepositoryNotFoundError",
  { repositoryId: Schema.String, message: Schema.String },
) {}

export class HostedRepositoryForbiddenError extends Schema.TaggedError<HostedRepositoryForbiddenError>()(
  "HostedRepositoryForbiddenError",
  { repositoryId: Schema.String, message: Schema.String },
) {}

export class HostedRepositoryProviderUnavailableError extends Schema.TaggedError<HostedRepositoryProviderUnavailableError>()(
  "HostedRepositoryProviderUnavailableError",
  { provider: HostedRepositoryProviderSchema, message: Schema.String },
) {}

export class HostedRepositoryGithubUnavailableError extends Schema.TaggedError<HostedRepositoryGithubUnavailableError>()(
  "HostedRepositoryGithubUnavailableError",
  { reason: GithubRepositoryUnavailableReason, message: Schema.String },
) {}

export class HostedRepositoryNameTakenError extends Schema.TaggedError<HostedRepositoryNameTakenError>()(
  "HostedRepositoryNameTakenError",
  { owner: Schema.String, name: Schema.String, message: Schema.String },
) {}

export class HostedRepositoryMoveInProgressError extends Schema.TaggedError<HostedRepositoryMoveInProgressError>()(
  "HostedRepositoryMoveInProgressError",
  { repositoryId: Schema.String, message: Schema.String },
) {}

export class HostedRepositoryMoveRefusedError extends Schema.TaggedError<HostedRepositoryMoveRefusedError>()(
  "HostedRepositoryMoveRefusedError",
  {
    repositoryId: Schema.String,
    reason: HostedRepositoryMoveRefusal,
    status: HostedRepositoryStatusSchema,
    message: Schema.String,
  },
) {}
