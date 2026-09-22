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

  if (parsed.kind === "pull_request") return parsed.number === target.number;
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
});

export const GithubReferenceDetails = Schema.Union(
  GithubRepositoryReferenceDetails,
  GithubPullRequestReferenceDetails,
  GithubWorkflowReferenceDetails,
  GithubRunReferenceDetails,
  GithubJobReferenceDetails,
);

export type GithubReferenceDetails = typeof GithubReferenceDetails.Type;

export const GITHUB_REFERENCE_PROVIDER = {
  name: "github",
  parseUrl: parseGithubReferenceUrl,
  parseIdentifier: () => undefined,
} satisfies ExternalReferenceProvider<GithubReferenceTarget>;
