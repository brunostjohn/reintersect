import { Schema } from "effect";
import { TodoListSchema } from "#ai/tools/todoState";
import { PreviewSummary } from "./previewSchemas";

export const RepositoryId = Schema.String.pipe(Schema.minLength(1), Schema.maxLength(256));
export const RepositoryPath = Schema.String.pipe(Schema.minLength(1), Schema.maxLength(1024));
export const SANDBOX_PATH_DESCRIPTION =
  "Absolute sandbox path such as /reintersect/sandbox/repositories/owner-name/src/index.ts, or a path relative to the current base directory: the workDir of the only open repository when exactly one is open, otherwise /reintersect/sandbox.";

export const SandboxPath = Schema.String.pipe(
  Schema.minLength(1),
  Schema.maxLength(1024),
  Schema.annotations({ description: SANDBOX_PATH_DESCRIPTION }),
);

export const FileChangeStatus = Schema.Literal("created", "modified", "deleted", "renamed");

export const FileChange = Schema.Struct({
  path: RepositoryPath,
  status: FileChangeStatus,
  previousPath: Schema.optional(RepositoryPath),
  patch: Schema.String,
  binary: Schema.Boolean,
  additions: Schema.NonNegativeInt,
  deletions: Schema.NonNegativeInt,
  beforeHash: Schema.optional(Schema.String),
  afterHash: Schema.optional(Schema.String),
});

export const FileChangeSet = Schema.Struct({
  changes: Schema.Array(FileChange),
  summary: Schema.String,
});

export const GitDiffMode = Schema.Literal("working-tree", "staged", "branch");

export const GitDiffResult = Schema.Struct({
  ...FileChangeSet.fields,
  mode: GitDiffMode,
  baseSha: Schema.optional(Schema.String),
});

export const FileMutationOperation = Schema.Literal("create", "edit", "delete");

export const FileMutationResult = Schema.Struct({
  operation: FileMutationOperation,
  changes: Schema.Array(FileChange),
  summary: Schema.String,
});

export const CommandStatus = Schema.Literal(
  "queued",
  "running",
  "completed",
  "failed",
  "cancelled",
  "timedOut",
  "lost",
  "outputLimitExceeded",
);

export const CommandResult = Schema.Struct({
  commandId: Schema.String,
  taskId: Schema.optional(Schema.String),
  command: Schema.String,
  cwd: Schema.optional(Schema.String),
  status: CommandStatus,
  startedAt: Schema.String,
  finishedAt: Schema.optional(Schema.String),
  exitCode: Schema.optional(Schema.Int),
  totalBytes: Schema.NonNegativeInt,
  totalLines: Schema.NonNegativeInt,
  head: Schema.optional(Schema.String),
  tail: Schema.optional(Schema.String),
  diagnostic: Schema.optional(Schema.String),
  keyLines: Schema.optional(Schema.Array(Schema.String)),
  omittedBytes: Schema.NonNegativeInt,
  omittedLines: Schema.NonNegativeInt,
  modelOutputTruncated: Schema.Boolean,
  warnings: Schema.optional(Schema.Array(Schema.String)),
});

export const AgentTaskKindLiteral = Schema.Literal(
  "command",
  "repositorySetup",
  "subagent",
  "backgroundCommand",
  "monitor",
);

export const AgentTaskStateLiteral = Schema.Literal(
  "running",
  "completed",
  "failed",
  "cancelled",
  "lost",
);

export const AgentTaskSnapshot = Schema.Struct({
  taskId: Schema.String,
  kind: AgentTaskKindLiteral,
  description: Schema.String,
  state: AgentTaskStateLiteral,
  summary: Schema.optional(Schema.String),
  commandId: Schema.optional(Schema.String),
  repositoryId: Schema.optional(RepositoryId),
  startedAt: Schema.String,
  finishedAt: Schema.optional(Schema.String),
});

export const TasksResult = Schema.Struct({
  tasks: Schema.Array(AgentTaskSnapshot),
  allDone: Schema.Boolean,
});

export const CommandOutputChunk = Schema.Struct({
  cursor: Schema.NonNegativeInt,
  stream: Schema.Literal("stdout", "stderr"),
  content: Schema.String,
});

export const CommandOutputPage = Schema.Struct({
  commandId: Schema.String,
  chunks: Schema.Array(CommandOutputChunk),
  nextCursor: Schema.optional(Schema.String),
  totalBytes: Schema.NonNegativeInt,
  totalLines: Schema.NonNegativeInt,
  complete: Schema.Boolean,
});

export const RepositorySummary = Schema.Struct({
  repositoryId: RepositoryId,
  owner: Schema.String,
  name: Schema.String,
  fullName: Schema.String,
  defaultBranch: Schema.String,
  private: Schema.Boolean,
});

export const RepositoryListing = Schema.Struct({
  repositories: Schema.Array(RepositorySummary),
  source: Schema.Literal("github", "cache").pipe(
    Schema.annotations({
      description:
        "github means the list was read from GitHub just now. cache means GitHub was unreachable and this list is at most ten minutes old, so a repository connected since then is missing.",
    }),
  ),
});

export const RepositorySetupStatus = Schema.Struct({
  taskId: Schema.String,
  state: Schema.Literal("running", "completed"),
  durationMilliseconds: Schema.NonNegativeInt,
  steps: Schema.Array(
    Schema.Struct({
      command: Schema.String,
      output: Schema.String,
      state: Schema.Literal("running", "completed", "failed"),
    }),
  ),
  warnings: Schema.Array(Schema.String),
});

export const OpenedRepository = Schema.Struct({
  repositoryId: RepositoryId,
  fullName: Schema.String,
  defaultBranch: Schema.String,
  branch: Schema.String,
  workDir: Schema.String,
  alreadyOpen: Schema.optional(Schema.Boolean),
  continued: Schema.optional(
    Schema.Struct({
      branch: Schema.String,
      pullRequestNumber: Schema.optional(Schema.Int),
      pullRequestUrl: Schema.optional(Schema.String),
    }),
  ),
  emptyRepository: Schema.optional(
    Schema.String.annotations({
      description:
        "Present only when the repository has no commits on GitHub yet: what the first commit and SubmitDraftPullRequest do there.",
    }),
  ),
  cacheBypassed: Schema.Boolean,
  cache: Schema.Array(
    Schema.Struct({
      cacheName: Schema.String,
      state: Schema.Literal("disabled", "cold", "restored", "saved", "warning", "skipped"),
      reason: Schema.optional(
        Schema.Literal("model_bypass", "size_limit", "insufficient_disk", "time_budget"),
      ),
      bytes: Schema.optional(Schema.NonNegativeInt),
      durationMilliseconds: Schema.optional(Schema.NonNegativeInt),
      warning: Schema.optional(Schema.String),
    }),
  ),
  setup: Schema.optional(RepositorySetupStatus),
});

export const GithubAuthor = Schema.Struct({
  login: Schema.String,
  name: Schema.String,
  avatarUrl: Schema.optional(Schema.String),
});

export const PullRequestResult = Schema.Struct({
  repository: Schema.String,
  number: Schema.Int,
  title: Schema.String,
  url: Schema.String,
  draft: Schema.Boolean,
  state: Schema.Literal("open", "closed", "merged"),
  branch: Schema.String,
  author: Schema.optional(GithubAuthor),
  status: Schema.Literal("created", "updated", "recreated"),
  previousNumber: Schema.optional(Schema.Int),
  workspaceConfigurationOffer: Schema.optional(
    Schema.Struct({
      repositoryId: RepositoryId,
      path: Schema.Literal("reintersect.toml"),
    }),
  ),
});

export const InitialCommitResult = Schema.Struct({
  status: Schema.Literal("initialCommit"),
  repository: Schema.String,
  branch: Schema.String,
  url: Schema.String,
  headSha: Schema.String,
  commitsPushed: Schema.NonNegativeInt,
  note: Schema.String,
});

export const SubmitDraftPullRequestResult = Schema.Union(PullRequestResult, InitialCommitResult);

export const PullRequestReadyResult = Schema.Struct({
  repository: Schema.String,
  number: Schema.Int,
  url: Schema.String,
  branch: Schema.String,
  draft: Schema.Boolean,
  alreadyReady: Schema.Boolean,
});

export const PullRequestClosedResult = Schema.Struct({
  repository: Schema.String,
  number: Schema.Int,
  url: Schema.String,
  branch: Schema.String,
  state: Schema.Literal("closed", "merged"),
  alreadyClosed: Schema.Boolean,
});

export const WorkspaceConfigurationPullRequestResult = Schema.Struct({
  status: Schema.Literal("created", "updated", "recreated", "alreadyConfigured"),
  repository: Schema.String,
  changes: Schema.optional(FileChangeSet),
  pullRequest: Schema.optional(PullRequestResult),
});

export const PullRequestCheckSummary = Schema.Struct({
  available: Schema.Boolean,
  total: Schema.NonNegativeInt,
  success: Schema.NonNegativeInt,
  failure: Schema.NonNegativeInt,
  pending: Schema.NonNegativeInt,
  failing: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      conclusion: Schema.String,
      detailsUrl: Schema.optional(Schema.String),
      summary: Schema.optional(Schema.String),
      annotations: Schema.optional(
        Schema.Array(
          Schema.Struct({
            path: Schema.String,
            startLine: Schema.Int,
            endLine: Schema.Int,
            level: Schema.String,
            message: Schema.String,
          }),
        ),
      ),
    }),
  ),
});

export const PullRequestReviewSummary = Schema.Struct({
  approved: Schema.NonNegativeInt,
  changesRequested: Schema.NonNegativeInt,
  commented: Schema.NonNegativeInt,
  latest: Schema.Array(
    Schema.Struct({
      author: Schema.String,
      state: Schema.String,
      submittedAt: Schema.optional(Schema.String),
      body: Schema.optional(Schema.String),
      url: Schema.optional(Schema.String),
    }),
  ),
});

export const PullRequestStatusResult = Schema.Struct({
  repository: Schema.String,
  number: Schema.Int,
  title: Schema.String,
  url: Schema.String,
  state: Schema.Literal("open", "closed", "merged"),
  draft: Schema.Boolean,
  branch: Schema.String,
  author: Schema.optional(GithubAuthor),
  headSha: Schema.String,
  localHeadPublished: Schema.Boolean,
  ownPullRequest: Schema.Boolean,
  mergeable: Schema.optional(Schema.Boolean),
  mergeableState: Schema.optional(Schema.String),
  checks: PullRequestCheckSummary,
  reviews: PullRequestReviewSummary,
  reviewComments: Schema.Struct({
    count: Schema.NonNegativeInt,
    truncated: Schema.Boolean,
    latest: Schema.optional(
      Schema.Array(
        Schema.Struct({
          id: Schema.Int,
          author: Schema.String,
          path: Schema.String,
          line: Schema.optional(Schema.Int),
          body: Schema.String,
          inReplyToId: Schema.optional(Schema.Int),
          url: Schema.String,
          createdAt: Schema.String,
        }),
      ),
    ),
  }),
  updatedAt: Schema.String,
});

export const WorkStatusResult = Schema.Struct({
  previews: Schema.Array(PreviewSummary),
  repositories: Schema.Array(
    Schema.Struct({
      repositoryId: RepositoryId,
      fullName: Schema.String,
      branch: Schema.String,
      workDir: Schema.String,
      dirtyFiles: Schema.optional(Schema.NonNegativeInt),
      commitsAhead: Schema.optional(Schema.NonNegativeInt),
      pullRequest: Schema.optional(
        Schema.Struct({ number: Schema.Int, url: Schema.String, state: Schema.String }),
      ),
      published: Schema.optional(Schema.Boolean),
      emptyRepository: Schema.optional(Schema.String),
      setup: Schema.optional(
        Schema.Struct({ taskId: Schema.String, state: AgentTaskStateLiteral }),
      ),
    }),
  ),
  commands: Schema.Array(
    Schema.Struct({
      commandId: Schema.String,
      taskId: Schema.optional(Schema.String),
      command: Schema.String,
      status: CommandStatus,
      mode: Schema.Literal("foreground", "background"),
    }),
  ),
  tasks: Schema.Array(AgentTaskSnapshot),
  todos: TodoListSchema,
});

export const COMMIT_FILE_LIMIT = 50;

export const CommitFile = Schema.Struct({
  path: Schema.String,
  status: FileChangeStatus,
  additions: Schema.NonNegativeInt,
  deletions: Schema.NonNegativeInt,
  previousPath: Schema.optional(Schema.String),
  binary: Schema.Boolean,
});

export const CommitAuthor = Schema.Struct({
  name: Schema.String,
  email: Schema.String,
  login: Schema.optional(Schema.String),
  avatarUrl: Schema.optional(Schema.String),
});

export const CommitResult = Schema.Struct({
  repository: Schema.String,
  sha: Schema.String,
  message: Schema.String,
  author: CommitAuthor,
  committedAt: Schema.String,
  filesChanged: Schema.NonNegativeInt,
  additions: Schema.NonNegativeInt,
  deletions: Schema.NonNegativeInt,
  files: Schema.Array(CommitFile),
  filesTruncated: Schema.Boolean,
  hookOutput: Schema.optional(Schema.String),
  hookOutputTruncated: Schema.Boolean,
});

export type AgentTaskSnapshot = Schema.Schema.Type<typeof AgentTaskSnapshot>;
export type TasksResult = Schema.Schema.Type<typeof TasksResult>;
export type FileChangeSet = Schema.Schema.Type<typeof FileChangeSet>;
export type GitDiffMode = Schema.Schema.Type<typeof GitDiffMode>;
export type GitDiffResult = Schema.Schema.Type<typeof GitDiffResult>;
export type FileMutationResult = Schema.Schema.Type<typeof FileMutationResult>;
export type CommandResult = Schema.Schema.Type<typeof CommandResult>;
export type CommandOutputPage = Schema.Schema.Type<typeof CommandOutputPage>;
export type RepositorySummary = Schema.Schema.Type<typeof RepositorySummary>;
export type RepositoryListing = Schema.Schema.Type<typeof RepositoryListing>;
export type RepositorySetupStatus = Schema.Schema.Type<typeof RepositorySetupStatus>;
export type OpenedRepository = Schema.Schema.Type<typeof OpenedRepository>;
export type PullRequestResult = Schema.Schema.Type<typeof PullRequestResult>;
export type InitialCommitResult = Schema.Schema.Type<typeof InitialCommitResult>;
export type SubmitDraftPullRequestResult = Schema.Schema.Type<typeof SubmitDraftPullRequestResult>;
export type PullRequestReadyResult = Schema.Schema.Type<typeof PullRequestReadyResult>;
export type PullRequestClosedResult = Schema.Schema.Type<typeof PullRequestClosedResult>;
export type WorkspaceConfigurationPullRequestResult = Schema.Schema.Type<
  typeof WorkspaceConfigurationPullRequestResult
>;
export type CommitFile = Schema.Schema.Type<typeof CommitFile>;
export type CommitAuthor = Schema.Schema.Type<typeof CommitAuthor>;
export type GithubAuthor = Schema.Schema.Type<typeof GithubAuthor>;
export type CommitResult = Schema.Schema.Type<typeof CommitResult>;
export type PullRequestStatusResult = Schema.Schema.Type<typeof PullRequestStatusResult>;
export type WorkStatusResult = Schema.Schema.Type<typeof WorkStatusResult>;
