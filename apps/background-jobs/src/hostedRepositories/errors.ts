import { Schema } from "effect";

export const HostedGitOperation = Schema.Literal(
  "inspect",
  "clone",
  "pull",
  "commit",
  "push",
  "mirror",
);
export type HostedGitOperation = typeof HostedGitOperation.Type;

export const HostedPushRefusalReason = Schema.Literal(
  "inactive",
  "not-empty",
  "branch-missing",
  "no-commits",
);
export type HostedPushRefusalReason = typeof HostedPushRefusalReason.Type;

export const HostedPushRejection = Schema.Literal(
  "moved",
  "protected-branch",
  "workflows-permission",
  "rejected",
);
export type HostedPushRejection = typeof HostedPushRejection.Type;

export class HostedRepositoryGitError extends Schema.TaggedError<HostedRepositoryGitError>()(
  "HostedRepositoryGitError",
  {
    repositoryId: Schema.String,
    operation: HostedGitOperation,
    message: Schema.String,
    output: Schema.optional(Schema.String),
  },
) {}

export class HostedRepositoryRulesUnavailableError extends Schema.TaggedError<HostedRepositoryRulesUnavailableError>()(
  "HostedRepositoryRulesUnavailableError",
  { repositoryId: Schema.String, message: Schema.String },
) {}

export class HostedRepositoryPushRefusedError extends Schema.TaggedError<HostedRepositoryPushRefusedError>()(
  "HostedRepositoryPushRefusedError",
  { repositoryId: Schema.String, reason: HostedPushRefusalReason, message: Schema.String },
) {}

export class HostedRepositoryPushRejectedError extends Schema.TaggedError<HostedRepositoryPushRejectedError>()(
  "HostedRepositoryPushRejectedError",
  {
    repositoryId: Schema.String,
    reason: HostedPushRejection,
    message: Schema.String,
    output: Schema.String,
  },
) {}

export const HostedCheckoutRefusal = Schema.Literal(
  "missing-folder",
  "checkout-mismatch",
  "secret-files",
);
export type HostedCheckoutRefusal = typeof HostedCheckoutRefusal.Type;

export class HostedRepositoryCheckoutRefusedError extends Schema.TaggedError<HostedRepositoryCheckoutRefusedError>()(
  "HostedRepositoryCheckoutRefusedError",
  { repositoryId: Schema.String, reason: HostedCheckoutRefusal, message: Schema.String },
) {}
