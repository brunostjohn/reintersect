import type { ExternalReferenceProvider } from "./types";
import { Schema } from "effect";
import { ExternalReferenceDisplayFields } from "./common";
import { parseGithubReferenceUrl } from "./githubUrl";

export { parseGithubReferenceUrl } from "./githubUrl";

const GITHUB_URL_MAX_LENGTH = 4096;
const GITHUB_OWNER_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
const GITHUB_REPOSITORY_PATTERN = /^[A-Za-z0-9._-]{1,100}$/;

interface GithubReferenceTargetIdentity {
  readonly provider: string;
  readonly kind: string;
  readonly owner: string;
  readonly repo: string;
  readonly identifier: string;
  readonly url: string;
  readonly number?: number;
  readonly workflowId?: string;
  readonly runId?: number;
  readonly jobId?: number;
  readonly attempt?: number;
  readonly ref?: string;
  readonly path?: string;
}

const matchesGithubReferenceTarget = (target: GithubReferenceTargetIdentity) => {
  const parsed = parseGithubReferenceUrl(target.url);

  if (
    !parsed ||
    parsed.provider !== target.provider ||
    parsed.kind !== target.kind ||
    parsed.owner !== target.owner ||
    parsed.repo !== target.repo ||
    parsed.identifier !== target.identifier ||
    parsed.url !== target.url
  )
    return false;

  if (parsed.kind === "pull_request" || parsed.kind === "issue")
    return parsed.number === target.number;
  if (parsed.kind === "file") return parsed.ref === target.ref && parsed.path === target.path;
  if (parsed.kind === "workflow") return parsed.workflowId === target.workflowId;
  if (parsed.kind === "run")
    return parsed.runId === target.runId && parsed.attempt === target.attempt;
  if (parsed.kind === "job") return parsed.runId === target.runId && parsed.jobId === target.jobId;

  return true;
};

const GithubOwner = Schema.String.pipe(Schema.pattern(GITHUB_OWNER_PATTERN));
const GithubRepository = Schema.String.pipe(Schema.pattern(GITHUB_REPOSITORY_PATTERN));
const GithubIdentifier = Schema.String.pipe(
  Schema.minLength(1),
  Schema.maxLength(GITHUB_URL_MAX_LENGTH),
);
const GithubUrl = Schema.String.pipe(Schema.minLength(1), Schema.maxLength(GITHUB_URL_MAX_LENGTH));
const GithubPositiveInteger = Schema.Number.pipe(
  Schema.finite(),
  Schema.int(),
  Schema.between(1, Number.MAX_SAFE_INTEGER),
);
const GithubNonNegativeInteger = Schema.Number.pipe(
  Schema.finite(),
  Schema.int(),
  Schema.between(0, Number.MAX_SAFE_INTEGER),
);
const GithubFileRef = Schema.String.pipe(Schema.minLength(1), Schema.maxLength(255));
const GithubFilePath = Schema.String.pipe(Schema.minLength(1), Schema.maxLength(1024));

const GithubTargetBaseFields = {
  provider: Schema.Literal("github"),
  owner: GithubOwner,
  repo: GithubRepository,
  identifier: GithubIdentifier,
  url: GithubUrl,
};

export const GithubRepositoryReferenceTarget = Schema.Struct({
  ...GithubTargetBaseFields,
  kind: Schema.Literal("repository"),
}).pipe(Schema.filter(matchesGithubReferenceTarget));

export const GithubPullRequestReferenceTarget = Schema.Struct({
  ...GithubTargetBaseFields,
  kind: Schema.Literal("pull_request"),
  number: GithubPositiveInteger,
}).pipe(Schema.filter(matchesGithubReferenceTarget));

export const GithubIssueReferenceTarget = Schema.Struct({
  ...GithubTargetBaseFields,
  kind: Schema.Literal("issue"),
  number: GithubPositiveInteger,
}).pipe(Schema.filter(matchesGithubReferenceTarget));

export const GithubFileReferenceTarget = Schema.Struct({
  ...GithubTargetBaseFields,
  kind: Schema.Literal("file"),
  ref: GithubFileRef,
  path: GithubFilePath,
}).pipe(Schema.filter(matchesGithubReferenceTarget));

export const GithubWorkflowReferenceTarget = Schema.Struct({
  ...GithubTargetBaseFields,
  kind: Schema.Literal("workflow"),
  workflowId: Schema.String.pipe(Schema.minLength(1), Schema.maxLength(256)),
}).pipe(Schema.filter(matchesGithubReferenceTarget));

export const GithubRunReferenceTarget = Schema.Struct({
  ...GithubTargetBaseFields,
  kind: Schema.Literal("run"),
  runId: GithubPositiveInteger,
  attempt: Schema.optional(GithubPositiveInteger),
}).pipe(Schema.filter(matchesGithubReferenceTarget));

export const GithubJobReferenceTarget = Schema.Struct({
  ...GithubTargetBaseFields,
  kind: Schema.Literal("job"),
  runId: GithubPositiveInteger,
  jobId: GithubPositiveInteger,
}).pipe(Schema.filter(matchesGithubReferenceTarget));

export const GithubReferenceTarget = Schema.Union(
  GithubRepositoryReferenceTarget,
  GithubPullRequestReferenceTarget,
  GithubIssueReferenceTarget,
  GithubFileReferenceTarget,
  GithubWorkflowReferenceTarget,
  GithubRunReferenceTarget,
  GithubJobReferenceTarget,
);

export type GithubReferenceTarget = typeof GithubReferenceTarget.Type;

const GithubReferenceDetailsBaseFields = {
  provider: Schema.Literal("github"),
  ...ExternalReferenceDisplayFields,
  owner: GithubOwner,
  repo: GithubRepository,
};

const GithubBoundedText = Schema.String.pipe(Schema.maxLength(256));

export const GithubReviewState = Schema.Literal(
  "approved",
  "changes_requested",
  "commented",
  "dismissed",
);
export const GithubReviewDecision = Schema.Literal(
  "approved",
  "changes_requested",
  "review_required",
);

export const GithubPullRequestReviewer = Schema.Struct({
  login: GithubBoundedText,
  state: GithubReviewState,
});

export const GithubPullRequestLabel = Schema.Struct({
  name: GithubBoundedText,
  color: Schema.NullOr(Schema.String.pipe(Schema.pattern(/^[0-9a-fA-F]{6}$/))),
});

export const GithubRepositoryReferenceDetails = Schema.Struct({
  ...GithubReferenceDetailsBaseFields,
  kind: Schema.Literal("repository"),
  private: Schema.Boolean,
  defaultBranch: Schema.NullOr(Schema.String),
  language: Schema.NullOr(Schema.String),
  readmeExcerpt: Schema.NullOr(Schema.String),
  openPrCount: Schema.NullOr(GithubNonNegativeInteger),
  pushedAt: Schema.NullOr(Schema.String),
  updatedAt: Schema.String,
  archived: Schema.Boolean,
  topics: Schema.optional(Schema.Array(GithubBoundedText).pipe(Schema.maxItems(50))),
  stargazers: Schema.optional(Schema.NullOr(GithubNonNegativeInteger)),
  visibility: Schema.optional(Schema.NullOr(GithubBoundedText)),
  htmlUrl: Schema.optional(Schema.NullOr(GithubUrl)),
  ownerAvatarUrl: Schema.optional(Schema.NullOr(GithubUrl)),
});

const GithubPullRequestChecks = Schema.Struct({
  runUrl: Schema.NullOr(
    Schema.String.pipe(Schema.filter((value) => parseGithubReferenceUrl(value)?.kind === "run")),
  ),
  total: GithubNonNegativeInteger,
  failing: GithubNonNegativeInteger,
  running: GithubNonNegativeInteger,
});

export const GithubPullRequestReferenceDetails = Schema.Struct({
  ...GithubReferenceDetailsBaseFields,
  kind: Schema.Literal("pull_request"),
  number: GithubPositiveInteger,
  state: Schema.Literal("open", "closed", "merged"),
  draft: Schema.NullOr(Schema.Boolean),
  author: Schema.NullOr(Schema.String),
  baseBranch: Schema.NullOr(Schema.String),
  headBranch: Schema.NullOr(Schema.String),
  additions: GithubNonNegativeInteger,
  deletions: GithubNonNegativeInteger,
  changedFiles: GithubNonNegativeInteger,
  checks: Schema.NullOr(GithubPullRequestChecks),
  updatedAt: Schema.NullOr(Schema.String),
  createdAt: Schema.optional(Schema.NullOr(Schema.String)),
  mergedAt: Schema.optional(Schema.NullOr(Schema.String)),
  closedAt: Schema.optional(Schema.NullOr(Schema.String)),
  labels: Schema.optional(Schema.Array(GithubPullRequestLabel).pipe(Schema.maxItems(50))),
  requestedReviewers: Schema.optional(Schema.Array(GithubBoundedText).pipe(Schema.maxItems(50))),
  reviewDecision: Schema.optional(Schema.NullOr(GithubReviewDecision)),
  reviewers: Schema.optional(Schema.Array(GithubPullRequestReviewer).pipe(Schema.maxItems(50))),
  mergeableState: Schema.optional(Schema.NullOr(GithubBoundedText)),
  milestone: Schema.optional(Schema.NullOr(GithubBoundedText)),
  headSha: Schema.optional(Schema.NullOr(GithubBoundedText)),
  commentCount: Schema.optional(Schema.NullOr(GithubNonNegativeInteger)),
  authorAvatarUrl: Schema.optional(Schema.NullOr(GithubUrl)),
});

export const GithubIssueState = Schema.Literal("open", "closed");

export const GithubIssueStateReason = Schema.Literal(
  "completed",
  "not_planned",
  "duplicate",
  "reopened",
);

export const GithubIssueReferenceDetails = Schema.Struct({
  ...GithubReferenceDetailsBaseFields,
  kind: Schema.Literal("issue"),
  number: GithubPositiveInteger,
  state: GithubIssueState,
  stateReason: Schema.NullOr(GithubIssueStateReason),
  author: Schema.NullOr(GithubBoundedText),
  createdAt: Schema.NullOr(Schema.String),
  updatedAt: Schema.NullOr(Schema.String),
  closedAt: Schema.NullOr(Schema.String),
  commentCount: Schema.NullOr(GithubNonNegativeInteger),
  labels: Schema.optional(Schema.Array(GithubPullRequestLabel).pipe(Schema.maxItems(50))),
  assignees: Schema.optional(Schema.Array(GithubBoundedText).pipe(Schema.maxItems(50))),
  milestone: Schema.optional(Schema.NullOr(GithubBoundedText)),
  authorAvatarUrl: Schema.optional(Schema.NullOr(GithubUrl)),
});

export const GithubFileReferenceDetails = Schema.Struct({
  ...GithubReferenceDetailsBaseFields,
  kind: Schema.Literal("file"),
  path: GithubFilePath,
  ref: GithubFileRef,
  sha: Schema.NullOr(GithubBoundedText),
  size: Schema.NullOr(GithubNonNegativeInteger),
  language: Schema.NullOr(GithubBoundedText),
  htmlUrl: Schema.NullOr(GithubUrl),
  lastCommitAt: Schema.optional(Schema.NullOr(Schema.String)),
});

export const GithubWorkflowReferenceDetails = Schema.Struct({
  ...GithubReferenceDetailsBaseFields,
  kind: Schema.Literal("workflow"),
  state: Schema.NullOr(Schema.String),
  path: Schema.NullOr(Schema.String),
});

export const GithubRunReferenceDetails = Schema.Struct({
  ...GithubReferenceDetailsBaseFields,
  kind: Schema.Literal("run"),
  runId: GithubPositiveInteger,
  runNumber: GithubPositiveInteger,
  workflowName: Schema.NullOr(Schema.String),
  status: Schema.NullOr(Schema.String),
  conclusion: Schema.NullOr(Schema.String),
  event: Schema.NullOr(Schema.String),
  actor: Schema.NullOr(Schema.String),
  headBranch: Schema.NullOr(Schema.String),
  headSha: Schema.NullOr(Schema.String),
  startedAt: Schema.NullOr(Schema.String),
  completedAt: Schema.NullOr(Schema.String),
  durationMs: Schema.NullOr(GithubNonNegativeInteger),
  pullRequest: Schema.NullOr(GithubPositiveInteger),
  jobs: Schema.Array(
    Schema.Struct({
      jobId: GithubPositiveInteger,
      name: Schema.String,
      status: Schema.String,
      conclusion: Schema.NullOr(Schema.String),
      startedAt: Schema.NullOr(Schema.String),
      completedAt: Schema.NullOr(Schema.String),
      durationMs: Schema.NullOr(GithubNonNegativeInteger),
      failedStep: Schema.NullOr(Schema.String),
    }),
  ).pipe(Schema.maxItems(100)),
  totalJobs: Schema.NullOr(GithubNonNegativeInteger),
  jobsUnavailable: Schema.Boolean,
  updatedAt: Schema.NullOr(Schema.String),
  attempt: Schema.optional(Schema.NullOr(GithubPositiveInteger)),
  headCommitMessage: Schema.optional(Schema.NullOr(Schema.String.pipe(Schema.maxLength(1000)))),
  actorAvatarUrl: Schema.optional(Schema.NullOr(GithubUrl)),
});

export const GithubJobReferenceDetails = Schema.Struct({
  workflowName: Schema.NullOr(Schema.String),
  runNumber: Schema.NullOr(GithubPositiveInteger),
  ...GithubReferenceDetailsBaseFields,
  kind: Schema.Literal("job"),
  runId: GithubPositiveInteger,
  jobId: GithubPositiveInteger,
  status: Schema.NullOr(Schema.String),
  conclusion: Schema.NullOr(Schema.String),
  startedAt: Schema.NullOr(Schema.String),
  completedAt: Schema.NullOr(Schema.String),
  durationMs: Schema.NullOr(GithubNonNegativeInteger),
  failedStep: Schema.NullOr(Schema.String),
  steps: Schema.NullOr(
    Schema.Array(
      Schema.Struct({
        number: GithubPositiveInteger,
        name: Schema.String,
        status: Schema.String,
        conclusion: Schema.NullOr(Schema.String),
        durationMs: Schema.NullOr(GithubNonNegativeInteger),
      }),
    ),
  ),
  attempt: Schema.optional(Schema.NullOr(GithubPositiveInteger)),
  headCommitMessage: Schema.optional(Schema.NullOr(Schema.String.pipe(Schema.maxLength(1000)))),
});

export const GithubReferenceDetails = Schema.Union(
  GithubRepositoryReferenceDetails,
  GithubPullRequestReferenceDetails,
  GithubIssueReferenceDetails,
  GithubFileReferenceDetails,
  GithubWorkflowReferenceDetails,
  GithubRunReferenceDetails,
  GithubJobReferenceDetails,
);

export type GithubReferenceDetails = typeof GithubReferenceDetails.Type;

const GITHUB_FILE_LANGUAGES: Record<string, string> = {
  bash: "Shell",
  c: "C",
  cc: "C++",
  cjs: "JavaScript",
  cpp: "C++",
  cs: "C#",
  css: "CSS",
  dart: "Dart",
  ex: "Elixir",
  exs: "Elixir",
  go: "Go",
  graphql: "GraphQL",
  h: "C",
  hpp: "C++",
  hs: "Haskell",
  html: "HTML",
  java: "Java",
  js: "JavaScript",
  json: "JSON",
  jsx: "JavaScript",
  kt: "Kotlin",
  lua: "Lua",
  md: "Markdown",
  mdx: "MDX",
  mjs: "JavaScript",
  php: "PHP",
  prisma: "Prisma",
  py: "Python",
  rb: "Ruby",
  rs: "Rust",
  scala: "Scala",
  scss: "SCSS",
  sh: "Shell",
  sql: "SQL",
  svelte: "Svelte",
  swift: "Swift",
  toml: "TOML",
  ts: "TypeScript",
  tsx: "TypeScript",
  vue: "Vue",
  yaml: "YAML",
  yml: "YAML",
  zig: "Zig",
};

const GITHUB_ISSUE_STATE_REASONS: ReadonlyArray<typeof GithubIssueStateReason.Type> = [
  "completed",
  "not_planned",
  "duplicate",
  "reopened",
];

export const githubIssueStateReason = (value: string | null | undefined) =>
  GITHUB_ISSUE_STATE_REASONS.find((reason) => reason === value) ?? null;

export const githubFileLanguage = (path: string) => {
  const name = path.slice(path.lastIndexOf("/") + 1);
  const dot = name.lastIndexOf(".");

  return dot <= 0 ? null : (GITHUB_FILE_LANGUAGES[name.slice(dot + 1).toLowerCase()] ?? null);
};

export const GithubSearchFilter = Schema.Literal(
  "all",
  "repositories",
  "issues",
  "pull_requests",
  "code",
);

export type GithubSearchFilter = typeof GithubSearchFilter.Type;

export const GithubSearchQuery = Schema.Trim.pipe(
  Schema.filter((query) => query.length === 0 || (query.length >= 2 && query.length <= 200)),
  Schema.maxLength(200),
);

const GithubSearchResultBaseFields = {
  repository: GithubIdentifier,
  title: GithubBoundedText,
};

export const GithubRepositorySearchResult = Schema.Struct({
  ...GithubSearchResultBaseFields,
  target: GithubRepositoryReferenceTarget,
  description: Schema.NullOr(GithubBoundedText),
  private: Schema.Boolean,
  defaultBranch: Schema.NullOr(GithubBoundedText),
});

export const GithubIssueSearchResult = Schema.Struct({
  ...GithubSearchResultBaseFields,
  target: GithubIssueReferenceTarget,
  state: GithubIssueState,
  stateReason: Schema.NullOr(GithubIssueStateReason),
  author: Schema.NullOr(GithubBoundedText),
  updatedAt: Schema.NullOr(Schema.String),
  commentCount: Schema.NullOr(GithubNonNegativeInteger),
});

export const GithubPullRequestSearchResult = Schema.Struct({
  ...GithubSearchResultBaseFields,
  target: GithubPullRequestReferenceTarget,
  state: Schema.Literal("open", "closed", "merged"),
  draft: Schema.NullOr(Schema.Boolean),
  author: Schema.NullOr(GithubBoundedText),
  updatedAt: Schema.NullOr(Schema.String),
});

export const GithubCodeSearchResult = Schema.Struct({
  ...GithubSearchResultBaseFields,
  target: GithubFileReferenceTarget,
  path: GithubFilePath,
  ref: GithubFileRef,
  language: Schema.NullOr(GithubBoundedText),
});

export const GithubCodeSearchUnavailable = Schema.Literal("personal_connection_required");

export type GithubCodeSearchUnavailable = typeof GithubCodeSearchUnavailable.Type;

export const GITHUB_SEARCH_RESULT_LIMIT = 10;

export const GithubSearchResults = Schema.Struct({
  repositories: Schema.Array(GithubRepositorySearchResult).pipe(
    Schema.maxItems(GITHUB_SEARCH_RESULT_LIMIT),
  ),
  issues: Schema.Array(GithubIssueSearchResult).pipe(Schema.maxItems(GITHUB_SEARCH_RESULT_LIMIT)),
  pullRequests: Schema.Array(GithubPullRequestSearchResult).pipe(
    Schema.maxItems(GITHUB_SEARCH_RESULT_LIMIT),
  ),
  code: Schema.Struct({
    items: Schema.Array(GithubCodeSearchResult).pipe(Schema.maxItems(GITHUB_SEARCH_RESULT_LIMIT)),
    unavailable: Schema.NullOr(GithubCodeSearchUnavailable),
  }),
  truncated: Schema.Boolean,
});

export type GithubSearchResults = typeof GithubSearchResults.Type;

export const GITHUB_REFERENCE_PROVIDER = {
  name: "github",
  parseUrl: parseGithubReferenceUrl,
  parseIdentifier: () => undefined,
} satisfies ExternalReferenceProvider<GithubReferenceTarget>;
