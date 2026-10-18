import { Schema } from "effect";

export const HostedRepositoryKindName = Schema.Literal("AppSource", "AgentArtifact");

export type HostedRepositoryKindName = typeof HostedRepositoryKindName.Type;

export const HostedRepositoryProviderName = Schema.Literal("github", "code_storage");

export type HostedRepositoryProviderName = typeof HostedRepositoryProviderName.Type;

export const HostedRepositorySummary = Schema.Struct({
  repositoryId: Schema.String,
  kind: HostedRepositoryKindName,
  name: Schema.String,
  provider: HostedRepositoryProviderName,
  url: Schema.NullOr(Schema.String),
  defaultBranch: Schema.String,
  headSha: Schema.NullOr(Schema.String),
  lastPushedAt: Schema.NullOr(Schema.String),
  moving: Schema.Boolean,
  appId: Schema.NullOr(Schema.String),
});

export type HostedRepositorySummary = typeof HostedRepositorySummary.Type;

export const AppSourceRepository = Schema.Struct({
  repositoryId: Schema.String,
  provider: HostedRepositoryProviderName,
  url: Schema.NullOr(Schema.String),
  defaultBranch: Schema.String,
});

export type AppSourceRepository = typeof AppSourceRepository.Type;

export const HostedRepositoryRefusalReason = Schema.Literal(
  "not-found",
  "forbidden",
  "invalid-path",
  "checkout-mismatch",
  "repository-moved",
  "repository-moving",
  "repository-retired",
  "branch-moved",
  "branch-missing",
  "not-empty",
  "protected-branch",
  "workflows-permission",
  "push-rejected",
  "no-commits",
  "secret-files",
  "app-not-found",
  "app-forbidden",
  "app-already-linked",
  "wrong-kind",
  "repository-linked",
  "provider-unavailable",
  "storage-unavailable",
  "name-taken",
  "git-failed",
  "sandbox-unavailable",
);

export type HostedRepositoryRefusalReason = typeof HostedRepositoryRefusalReason.Type;

export const HostedRepositoryRefusal = Schema.Struct({
  status: Schema.Literal("refused"),
  reason: HostedRepositoryRefusalReason,
  message: Schema.String,
  recovery: Schema.String,
  repositoryId: Schema.optional(Schema.String),
  detail: Schema.optional(Schema.String),
});

export type HostedRepositoryRefusal = typeof HostedRepositoryRefusal.Type;

export const GithubFallbackReason = Schema.Literal(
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

export type GithubFallbackReason = typeof GithubFallbackReason.Type;

export const ListHostedRepositoriesOutput = Schema.Struct({
  repositories: Schema.Array(HostedRepositorySummary),
  truncated: Schema.Boolean,
});

export type ListHostedRepositoriesOutput = typeof ListHostedRepositoriesOutput.Type;

const HostedRepositoryGithubFix = Schema.Struct({
  reason: GithubFallbackReason,
  url: Schema.NullOr(Schema.String),
});

export const CreateHostedRepositoryOutput = Schema.Union(
  Schema.Struct({
    status: Schema.Literal("created"),
    repository: HostedRepositorySummary,
    path: Schema.String,
    branch: Schema.String,
    headSha: Schema.NullOr(Schema.String),
    pushed: Schema.Boolean,
    pushRefusal: Schema.optional(HostedRepositoryRefusal),
    linkedAppId: Schema.NullOr(Schema.String),
    githubUnavailableReason: Schema.NullOr(GithubFallbackReason),
    githubFix: Schema.optional(HostedRepositoryGithubFix),
    workspaceConfiguration: Schema.optional(Schema.Literal("existing", "added")),
    next: Schema.String,
  }),
  HostedRepositoryRefusal,
);

export type CreateHostedRepositoryOutput = typeof CreateHostedRepositoryOutput.Type;

export const HostedCheckoutSetup = Schema.Union(
  Schema.Struct({
    state: Schema.Literal("completed"),
    taskId: Schema.String,
    durationMilliseconds: Schema.NonNegativeInt,
    steps: Schema.Array(
      Schema.Struct({
        command: Schema.String,
        output: Schema.String,
        state: Schema.Literal("running", "completed", "failed"),
      }),
    ),
    warnings: Schema.Array(Schema.String),
  }),
  Schema.Struct({ state: Schema.Literal("skipped"), message: Schema.String }),
  Schema.Struct({
    state: Schema.Literal("failed"),
    message: Schema.String,
    output: Schema.optional(Schema.String),
    recovery: Schema.String,
  }),
);

export type HostedCheckoutSetup = typeof HostedCheckoutSetup.Type;

export const CloneHostedRepositoryOutput = Schema.Union(
  Schema.Struct({
    status: Schema.Literal("cloned", "initialized-empty", "already-cloned"),
    repository: HostedRepositorySummary,
    path: Schema.String,
    branch: Schema.String,
    headSha: Schema.NullOr(Schema.String),
    setup: Schema.optional(HostedCheckoutSetup),
  }),
  HostedRepositoryRefusal,
);

export type CloneHostedRepositoryOutput = typeof CloneHostedRepositoryOutput.Type;

export const PullHostedRepositoryOutput = Schema.Union(
  Schema.Struct({
    status: Schema.Literal("up-to-date", "fast-forwarded", "diverged", "remote-empty"),
    repository: HostedRepositorySummary,
    path: Schema.String,
    headSha: Schema.NullOr(Schema.String),
    remoteSha: Schema.NullOr(Schema.String),
    recovery: Schema.optional(Schema.String),
  }),
  HostedRepositoryRefusal,
);

export type PullHostedRepositoryOutput = typeof PullHostedRepositoryOutput.Type;

export const PushHostedRepositoryOutput = Schema.Union(
  Schema.Struct({
    status: Schema.Literal("pushed", "up-to-date"),
    repository: HostedRepositorySummary,
    path: Schema.String,
    branch: Schema.String,
    headSha: Schema.String,
    committed: Schema.Boolean,
    firstPush: Schema.Boolean,
  }),
  HostedRepositoryRefusal,
);

export type PushHostedRepositoryOutput = typeof PushHostedRepositoryOutput.Type;

export const LinkAppRepositoryOutput = Schema.Union(
  Schema.Struct({
    status: Schema.Literal("linked", "already-linked"),
    appId: Schema.String,
    appName: Schema.String,
    repository: HostedRepositorySummary,
  }),
  HostedRepositoryRefusal,
);

export type LinkAppRepositoryOutput = typeof LinkAppRepositoryOutput.Type;
