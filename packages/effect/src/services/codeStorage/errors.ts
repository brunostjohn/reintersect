import { Schema } from "effect";

export const CodeStorageOperation = Schema.Literal(
  "createRepository",
  "getRepository",
  "deleteRepository",
  "listRepositories",
  "listBranches",
  "archive",
  "pullUpstream",
  "detachUpstream",
  "mintGitCredential",
);
export type CodeStorageOperation = typeof CodeStorageOperation.Type;

export const CodeStorageProblemCode = Schema.Literal(
  "bad_request",
  "unauthorized",
  "forbidden",
  "not_found",
  "method_not_allowed",
  "request_timeout",
  "conflict",
  "precondition_failed",
  "payload_too_large",
  "unprocessable_entity",
  "rate_limited",
  "request_canceled",
  "internal_error",
  "not_implemented",
  "bad_gateway",
  "service_unavailable",
  "gateway_timeout",
  "authentication_unavailable",
  "insufficient_scope",
  "repo_claim_missing",
  "repo_name_mismatch",
  "route_not_found",
  "repository_not_found",
  "repository_deleted",
  "repository_thawing",
  "sync_in_progress",
  "upstream_already_configured",
  "branch_not_found",
  "ref_not_found",
  "merge_conflict",
  "credential_not_found",
  "credential_exists",
  "github_app_not_configured",
  "github_repository_inaccessible",
  "hosting_not_enabled",
  "hosting_project_not_found",
  "deployment_not_found",
  "deployment_project_name_in_use",
  "idempotency_key_reused",
);
export type CodeStorageProblemCode = typeof CodeStorageProblemCode.Type;

export const CodeStorageUnavailableReason = Schema.Literal(
  "network",
  "timeout",
  "upstream",
  "authentication",
  "thawing",
  "sync",
);
export type CodeStorageUnavailableReason = typeof CodeStorageUnavailableReason.Type;

const operationFields = {
  operation: CodeStorageOperation,
  repository: Schema.optional(Schema.String),
  code: Schema.optional(CodeStorageProblemCode),
  message: Schema.String,
};

export class CodeStorageNotFoundError extends Schema.TaggedError<CodeStorageNotFoundError>()(
  "CodeStorageNotFoundError",
  operationFields,
) {}

export class CodeStorageAlreadyExistsError extends Schema.TaggedError<CodeStorageAlreadyExistsError>()(
  "CodeStorageAlreadyExistsError",
  operationFields,
) {}

export class CodeStorageConflictError extends Schema.TaggedError<CodeStorageConflictError>()(
  "CodeStorageConflictError",
  operationFields,
) {}

export class CodeStorageUnauthorizedError extends Schema.TaggedError<CodeStorageUnauthorizedError>()(
  "CodeStorageUnauthorizedError",
  operationFields,
) {}

export class CodeStorageRateLimitedError extends Schema.TaggedError<CodeStorageRateLimitedError>()(
  "CodeStorageRateLimitedError",
  { ...operationFields, retryAfterSeconds: Schema.optional(Schema.NonNegative) },
) {}

export class CodeStorageInvalidRequestError extends Schema.TaggedError<CodeStorageInvalidRequestError>()(
  "CodeStorageInvalidRequestError",
  operationFields,
) {}

export class CodeStorageUnavailableError extends Schema.TaggedError<CodeStorageUnavailableError>()(
  "CodeStorageUnavailableError",
  {
    ...operationFields,
    reason: CodeStorageUnavailableReason,
    retryAfterSeconds: Schema.optional(Schema.NonNegative),
  },
) {}

export class CodeStorageMalformedResponseCause extends Schema.TaggedError<CodeStorageMalformedResponseCause>()(
  "CodeStorageMalformedResponseCause",
  { status: Schema.Int },
) {}

export class CodeStorageUnexpectedStatusCause extends Schema.TaggedError<CodeStorageUnexpectedStatusCause>()(
  "CodeStorageUnexpectedStatusCause",
  { status: Schema.Int },
) {}

export class CodeStorageSigningCause extends Schema.TaggedError<CodeStorageSigningCause>()(
  "CodeStorageSigningCause",
  {},
) {}

export const CodeStorageCause = Schema.Union(
  CodeStorageMalformedResponseCause,
  CodeStorageUnexpectedStatusCause,
  CodeStorageSigningCause,
);
export type CodeStorageCause = typeof CodeStorageCause.Type;

export class CodeStorageError extends Schema.TaggedError<CodeStorageError>()("CodeStorageError", {
  operation: CodeStorageOperation,
  repository: Schema.optional(Schema.String),
  message: Schema.String,
  cause: CodeStorageCause,
}) {}

export const CodeStorageFailure = Schema.Union(
  CodeStorageNotFoundError,
  CodeStorageAlreadyExistsError,
  CodeStorageConflictError,
  CodeStorageUnauthorizedError,
  CodeStorageRateLimitedError,
  CodeStorageInvalidRequestError,
  CodeStorageUnavailableError,
  CodeStorageError,
);
export type CodeStorageFailure = typeof CodeStorageFailure.Type;

export const CodeStorageConfigurationReason = Schema.Literal(
  "missing",
  "not-base64",
  "not-private-key",
  "unsupported-key",
);
export type CodeStorageConfigurationReason = typeof CodeStorageConfigurationReason.Type;

export class CodeStorageConfigurationError extends Schema.TaggedError<CodeStorageConfigurationError>()(
  "CodeStorageConfigurationError",
  { reason: CodeStorageConfigurationReason, message: Schema.String },
) {}

export const isRetryableCodeStorageFailure = (error: CodeStorageFailure) =>
  error._tag === "CodeStorageUnavailableError" || error._tag === "CodeStorageRateLimitedError";
