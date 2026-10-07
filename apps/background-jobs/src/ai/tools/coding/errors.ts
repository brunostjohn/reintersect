import { Schema } from "effect";

export const CodingErrorCode = Schema.Literal(
  "PATH_NOT_FOUND",
  "REPOSITORY_NOT_FOUND",
  "NOT_A_DIRECTORY",
  "INVALID_PATH",
  "PATH_OUTSIDE_REPOSITORY",
  "PERMISSION_DENIED",
  "FILE_ALREADY_EXISTS",
  "STALE_FILE",
  "UNSUPPORTED_MEDIA",
  "EDIT_TARGET_NOT_FOUND",
  "EDIT_TARGET_AMBIGUOUS",
  "EDIT_TARGETS_OVERLAP",
  "INVALID_COMMIT_MESSAGE",
  "NOTHING_TO_COMMIT",
  "GIT_IDENTITY_MISSING",
  "GIT_HOOK_FAILED",
  "COMMIT_FAILED",
  "NO_PULL_REQUEST",
  "SETUP_FAILED",
  "OUTPUT_LIMIT_EXCEEDED",
  "ENVIRONMENT_UNAVAILABLE",
  "REPOSITORY_NOT_OPEN",
  "REPOSITORY_AMBIGUOUS",
  "COMMAND_NOT_FOUND",
  "BRANCH_REJECTED",
  "BRANCH_MOVED",
  "PROTECTED_BRANCH",
  "COMMIT_ATTRIBUTION_MISSING",
  "SECRET_FILES",
  "WORKFLOWS_PERMISSION_MISSING",
  "PUSH_REJECTED",
  "GITHUB_UNAVAILABLE",
  "GITHUB_NOT_CONNECTED",
  "INTERNAL_FAILURE",
  "PREVIEW_NOT_FOUND",
  "PREVIEW_UNAVAILABLE",
  "BROWSER_FAILED",
  "BROWSER_UNAVAILABLE",
  "SCRIPT_FAILED",
  "SEARCH_FAILED",
  "ASSET_NOT_FOUND",
  "ASSET_NOT_READY",
);
export type CodingErrorCode = Schema.Schema.Type<typeof CodingErrorCode>;

const MatchingLineRange = Schema.Struct({
  startLine: Schema.Int.pipe(Schema.positive()),
  endLine: Schema.Int.pipe(Schema.positive()),
});

export class CodingActionableError extends Schema.TaggedError<CodingActionableError>()(
  "CodingActionableError",
  {
    code: CodingErrorCode,
    message: Schema.String,
    path: Schema.optional(Schema.String),
    expectedHash: Schema.optional(Schema.String),
    currentHash: Schema.optional(Schema.String),
    matchCount: Schema.optional(Schema.NonNegativeInt),
    matchingLineRanges: Schema.optional(Schema.Array(MatchingLineRange)),
    editIndex: Schema.optional(Schema.NonNegativeInt),
    similarPaths: Schema.optional(Schema.Array(Schema.String)),
    acceptedForms: Schema.optional(Schema.Array(Schema.String)),
    context: Schema.optional(Schema.String),
    suggestedRecovery: Schema.optional(Schema.String),
    correlationId: Schema.optional(Schema.String),
  },
) {}

export class CodingEnvironmentUnavailableError extends Schema.TaggedError<CodingEnvironmentUnavailableError>()(
  "CodingEnvironmentUnavailableError",
  { message: Schema.String, suggestedRecovery: Schema.optional(Schema.String) },
) {}

export class CodingRepositoryNotFoundError extends Schema.TaggedError<CodingRepositoryNotFoundError>()(
  "CodingRepositoryNotFoundError",
  {
    repositoryId: Schema.String,
    message: Schema.String,
    suggestedRecovery: Schema.optional(Schema.String),
  },
) {}

export class CodingPathRejectedError extends Schema.TaggedError<CodingPathRejectedError>()(
  "CodingPathRejectedError",
  {
    path: Schema.String,
    message: Schema.String,
    suggestedRecovery: Schema.optional(Schema.String),
  },
) {}

export class CodingCommandNotFoundError extends Schema.TaggedError<CodingCommandNotFoundError>()(
  "CodingCommandNotFoundError",
  {
    commandId: Schema.String,
    message: Schema.String,
    suggestedRecovery: Schema.optional(Schema.String),
  },
) {}

export class CodingBranchRejectedError extends Schema.TaggedError<CodingBranchRejectedError>()(
  "CodingBranchRejectedError",
  {
    branch: Schema.String,
    message: Schema.String,
    suggestedRecovery: Schema.optional(Schema.String),
  },
) {}

export class CodingProtectedBranchError extends Schema.TaggedError<CodingProtectedBranchError>()(
  "CodingProtectedBranchError",
  {
    branch: Schema.String,
    repository: Schema.String,
    message: Schema.String,
    suggestedRecovery: Schema.optional(Schema.String),
  },
) {}

export class CodingCommitRejectedError extends Schema.TaggedError<CodingCommitRejectedError>()(
  "CodingCommitRejectedError",
  {
    message: Schema.String,
    code: Schema.optional(CodingErrorCode),
    suggestedRecovery: Schema.optional(Schema.String),
  },
) {}

export const CodingGithubRejection = Schema.Literal(
  "unauthorized",
  "forbidden",
  "not_found",
  "unavailable",
);
export type CodingGithubRejection = Schema.Schema.Type<typeof CodingGithubRejection>;

export class CodingGithubUnavailableError extends Schema.TaggedError<CodingGithubUnavailableError>()(
  "CodingGithubUnavailableError",
  {
    operation: Schema.String,
    message: Schema.String,
    code: Schema.optional(Schema.Literal("GITHUB_NOT_CONNECTED")),
    rejection: Schema.optional(CodingGithubRejection),
    suggestedRecovery: Schema.optional(Schema.String),
  },
) {}

export class CodingTurnIncompleteError extends Schema.TaggedError<CodingTurnIncompleteError>()(
  "CodingTurnIncompleteError",
  { message: Schema.String },
) {}

export const CodingPublishFailure = Schema.Literal(
  "unpublished",
  "commands_running",
  "commit_failed",
  "moved",
  "attribution",
  "protected",
  "workflows",
  "rejected",
  "github",
  "environment",
);
export type CodingPublishFailure = Schema.Schema.Type<typeof CodingPublishFailure>;

export class CodingPublishFailedError extends Schema.TaggedError<CodingPublishFailedError>()(
  "CodingPublishFailedError",
  {
    reason: CodingPublishFailure,
    repository: Schema.optional(Schema.String),
    file: Schema.optional(Schema.String),
    message: Schema.String,
  },
) {}

export const CodingSemanticFailure = Schema.Union(
  CodingEnvironmentUnavailableError,
  CodingRepositoryNotFoundError,
  CodingPathRejectedError,
  CodingCommandNotFoundError,
  CodingBranchRejectedError,
  CodingProtectedBranchError,
  CodingCommitRejectedError,
  CodingGithubUnavailableError,
  CodingActionableError,
);

export const CodingToolFailure = CodingSemanticFailure;
export type CodingToolFailure = Schema.Schema.Type<typeof CodingToolFailure>;
