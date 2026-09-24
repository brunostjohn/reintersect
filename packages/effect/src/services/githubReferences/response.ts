import { HttpClientResponse } from "@effect/platform";
import { Array, Effect, Match, Option, Schema } from "effect";
import {
  GithubReferenceDetails,
  type GithubReferenceTarget,
  githubFileLanguage,
  githubIssueStateReason,
  parseGithubReferenceUrl,
} from "#schema/externalReferences/github";
import {
  ExternalReferenceInvalidTarget,
  ExternalReferenceNotFound,
} from "#schema/externalReferences/index";
import { readChecks } from "./checks";
import {
  GithubJobResponse,
  githubCommitMessage,
  readFileLastCommit,
  readJobWorkflow,
  readRepositoryExtras,
  readRunJobs,
  summarizeGithubJob,
} from "./enrichment";
import { readGithubPullRequestReviews, summarizeGithubReviews } from "./reviews";

const GITHUB_TEXT_LIMIT = 256;
const GITHUB_LIST_LIMIT = 50;
const GITHUB_EXCERPT_LIMIT = 1000;

const NullableText = Schema.NullOr(Schema.String);
const OptionalText = Schema.optional(NullableText);
const Actor = Schema.NullOr(Schema.Struct({ login: Schema.String, avatar_url: OptionalText }));
const Repository = Schema.Struct({
  full_name: Schema.String,
  owner: Schema.optional(Actor),
  description: NullableText,
  private: Schema.Boolean,
  default_branch: Schema.String,
  language: NullableText,
  pushed_at: NullableText,
  updated_at: Schema.String,
  archived: Schema.Boolean,
  html_url: OptionalText,
  visibility: OptionalText,
  stargazers_count: Schema.optional(Schema.NullOr(Schema.Number)),
  topics: Schema.optional(Schema.NullOr(Schema.Array(Schema.String))),
});
const PullRequest = Schema.Struct({
  number: Schema.Int,
  title: Schema.String,
  body: NullableText,
  state: Schema.Literal("open", "closed"),
  merged: Schema.Boolean,
  draft: Schema.Boolean,
  user: Actor,
  base: Schema.Struct({ ref: Schema.String, repo: Schema.Struct({ full_name: Schema.String }) }),
  head: Schema.Struct({
    ref: Schema.String,
    sha: Schema.String.pipe(Schema.pattern(/^[a-f0-9]{40,64}$/i)),
  }),
  additions: Schema.NonNegativeInt,
  deletions: Schema.NonNegativeInt,
  changed_files: Schema.NonNegativeInt,
  updated_at: Schema.String,
  created_at: OptionalText,
  merged_at: OptionalText,
  closed_at: OptionalText,
  mergeable_state: OptionalText,
  comments: Schema.optional(Schema.NullOr(Schema.Number)),
  milestone: Schema.optional(Schema.NullOr(Schema.Struct({ title: Schema.String }))),
  labels: Schema.optional(
    Schema.NullOr(Schema.Array(Schema.Struct({ name: Schema.String, color: OptionalText }))),
  ),
  requested_reviewers: Schema.optional(
    Schema.NullOr(Schema.Array(Schema.NullOr(Schema.Struct({ login: Schema.String })))),
  ),
});

const encodeContentsPath = (path: string) => path.split("/").map(encodeURIComponent).join("/");

export const boundedText = (value: string | null | undefined) =>
  value === null || value === undefined ? null : value.slice(0, GITHUB_TEXT_LIMIT);

export const boundedCount = (value: number | null | undefined) =>
  value === null || value === undefined || !Number.isSafeInteger(value) || value < 0 ? null : value;

const labelColor = (value: string | null | undefined) =>
  value && /^[0-9a-fA-F]{6}$/.test(value) ? value : null;

const pullRequestLabels = (labels: typeof PullRequest.Type.labels) =>
  Array.map(Array.take(labels ?? [], GITHUB_LIST_LIMIT), (label) => ({
    name: label.name.slice(0, GITHUB_TEXT_LIMIT),
    color: labelColor(label.color),
  }));

const pullRequestRequestedReviewers = (reviewers: typeof PullRequest.Type.requested_reviewers) =>
  Array.take(
    Array.filterMap(reviewers ?? [], (reviewer) => Option.fromNullable(reviewer?.login)),
    GITHUB_LIST_LIMIT,
  );
const IssueLabels = Schema.optional(
  Schema.NullOr(Schema.Array(Schema.Struct({ name: Schema.String, color: OptionalText }))),
);

const Issue = Schema.Struct({
  number: Schema.Int,
  title: Schema.String,
  body: NullableText,
  state: Schema.Literal("open", "closed"),
  state_reason: OptionalText,
  user: Actor,
  labels: IssueLabels,
  assignees: Schema.optional(
    Schema.NullOr(Schema.Array(Schema.NullOr(Schema.Struct({ login: Schema.String })))),
  ),
  milestone: Schema.optional(Schema.NullOr(Schema.Struct({ title: Schema.String }))),
  comments: Schema.optional(Schema.NullOr(Schema.Number)),
  created_at: OptionalText,
  updated_at: OptionalText,
  closed_at: OptionalText,
  html_url: OptionalText,
  repository_url: OptionalText,
  pull_request: Schema.optional(Schema.NullOr(Schema.Unknown)),
});

const ISSUE_REPOSITORY_URL = /\/repos\/([^/]+\/[^/]+)$/;

const issueRepositoryName = (body: typeof Issue.Type) => {
  const owned = ISSUE_REPOSITORY_URL.exec(body.repository_url ?? "")?.[1];

  if (owned) return owned.toLowerCase();

  const parsed = parseGithubReferenceUrl(body.html_url ?? "");

  return parsed ? `${parsed.owner}/${parsed.repo}`.toLowerCase() : "";
};

const issueAssignees = (assignees: typeof Issue.Type.assignees) =>
  Array.take(
    Array.filterMap(assignees ?? [], (assignee) =>
      Option.map(Option.fromNullable(assignee?.login), (login) =>
        login.slice(0, GITHUB_TEXT_LIMIT),
      ),
    ),
    GITHUB_LIST_LIMIT,
  );

const FileContent = Schema.Struct({
  type: Schema.String,
  name: Schema.String,
  path: Schema.String,
  sha: OptionalText,
  size: Schema.optional(Schema.NullOr(Schema.Number)),
  html_url: OptionalText,
});

const Workflow = Schema.Struct({
  id: Schema.Int,
  name: Schema.String,
  path: Schema.String,
  state: Schema.String,
});
const Run = Schema.Struct({
  id: Schema.Int,
  name: NullableText,
  display_title: Schema.String,
  run_number: Schema.Int,
  run_attempt: Schema.Int,
  status: Schema.String,
  conclusion: NullableText,
  event: Schema.String,
  head_branch: NullableText,
  head_sha: Schema.String,
  updated_at: Schema.String,
  repository: Schema.Struct({ full_name: Schema.String }),
  actor: Actor,
  triggering_actor: Schema.optional(Actor),
  run_started_at: NullableText,
  head_commit: Schema.NullOr(Schema.Struct({ message: Schema.String })),
  pull_requests: Schema.Array(Schema.Struct({ number: Schema.Int })),
});

const runActor = (run: typeof Run.Type) => {
  const actor = run.actor ?? run.triggering_actor ?? null;

  return { actor: actor?.login ?? null, actorAvatarUrl: actor?.avatar_url ?? null };
};

export const githubReferenceEndpoint = (target: GithubReferenceTarget) => {
  const repo = `/repos/${encodeURIComponent(target.owner)}/${encodeURIComponent(target.repo)}`;

  return Match.value(target).pipe(
    Match.when({ kind: "repository" }, () => repo),
    Match.when({ kind: "pull_request" }, (value) => `${repo}/pulls/${value.number}`),
    Match.when({ kind: "issue" }, (value) => `${repo}/issues/${value.number}`),
    Match.when(
      { kind: "file" },
      (value) =>
        `${repo}/contents/${encodeContentsPath(value.path)}?ref=${encodeURIComponent(value.ref)}`,
    ),
    Match.when(
      { kind: "workflow" },
      (value) => `${repo}/actions/workflows/${encodeURIComponent(value.workflowId)}`,
    ),
    Match.when(
      { kind: "run" },
      (value) =>
        `${repo}/actions/runs/${value.runId}${value.attempt ? `/attempts/${value.attempt}` : ""}`,
    ),
    Match.when({ kind: "job" }, (value) => `${repo}/actions/jobs/${value.jobId}`),
    Match.exhaustive,
  );
};

const requireIdentity = (matches: boolean) =>
  Effect.fail(
    new ExternalReferenceNotFound({ message: "Reference was not found or is inaccessible" }),
  ).pipe(Effect.unless(() => matches));

export const readGithubReferenceDetails = Effect.fn("GithubReferences.readDetails")(function* (
  target: GithubReferenceTarget,
  response: HttpClientResponse.HttpClientResponse,
) {
  const repoUrl = `https://api.github.com/repos/${encodeURIComponent(target.owner)}/${encodeURIComponent(target.repo)}`;
  const repositoryName = `${target.owner}/${target.repo}`.toLowerCase();
  const fields = yield* Match.value(target).pipe(
    Match.when({ kind: "repository" }, (value) =>
      Effect.gen(function* () {
        const body = yield* HttpClientResponse.schemaBodyJson(Repository)(response);

        yield* requireIdentity(body.full_name.toLowerCase() === repositoryName);

        const extras = yield* readRepositoryExtras(repoUrl);

        return {
          ...value,
          ...extras,
          title: value.repo,
          description: body.description,
          private: body.private,
          defaultBranch: body.default_branch,
          language: body.language,
          pushedAt: body.pushed_at,
          updatedAt: body.updated_at,
          archived: body.archived,
          topics: Array.map(Array.take(body.topics ?? [], GITHUB_LIST_LIMIT), (topic) =>
            topic.slice(0, GITHUB_TEXT_LIMIT),
          ),
          stargazers: boundedCount(body.stargazers_count),
          visibility: boundedText(body.visibility),
          htmlUrl: body.html_url ?? null,
          ownerAvatarUrl: body.owner?.avatar_url ?? null,
        };
      }),
    ),
    Match.when({ kind: "pull_request" }, (value) =>
      Effect.gen(function* () {
        const body = yield* HttpClientResponse.schemaBodyJson(PullRequest)(response);

        yield* requireIdentity(
          body.number === value.number && body.base.repo.full_name.toLowerCase() === repositoryName,
        );

        const checks = yield* readChecks(repoUrl, body.head.sha).pipe(
          Effect.catchTag("ExternalReferenceNotFound", () => Effect.succeed(null)),
        );
        const reviews = yield* readGithubPullRequestReviews(repoUrl, value.number);
        const requestedReviewers = pullRequestRequestedReviewers(body.requested_reviewers);
        const summary = reviews ? summarizeGithubReviews({ reviews, requestedReviewers }) : {};

        return {
          ...value,
          ...summary,
          checks,
          requestedReviewers,
          title: body.title,
          description: body.body,
          state: body.merged ? "merged" : body.state,
          draft: body.draft,
          author: body.user?.login ?? null,
          authorAvatarUrl: body.user?.avatar_url ?? null,
          baseBranch: body.base.ref,
          headBranch: body.head.ref,
          additions: body.additions,
          deletions: body.deletions,
          changedFiles: body.changed_files,
          updatedAt: body.updated_at,
          createdAt: body.created_at ?? null,
          mergedAt: body.merged_at ?? null,
          closedAt: body.closed_at ?? null,
          labels: pullRequestLabels(body.labels),
          mergeableState: boundedText(body.mergeable_state),
          milestone: boundedText(body.milestone?.title),
          headSha: boundedText(body.head.sha),
          commentCount: boundedCount(body.comments),
        };
      }),
    ),
    Match.when({ kind: "issue" }, (value) =>
      Effect.gen(function* () {
        const body = yield* HttpClientResponse.schemaBodyJson(Issue)(response);

        if (body.pull_request !== null && body.pull_request !== undefined) {
          return yield* new ExternalReferenceInvalidTarget({
            message: "That number names a pull request; link it as a pull request instead",
          });
        }

        yield* requireIdentity(
          body.number === value.number && issueRepositoryName(body) === repositoryName,
        );

        return {
          ...value,
          title: body.title,
          description: body.body === null ? null : body.body.slice(0, GITHUB_EXCERPT_LIMIT),
          state: body.state,
          stateReason: githubIssueStateReason(body.state_reason),
          author: boundedText(body.user?.login),
          authorAvatarUrl: body.user?.avatar_url ?? null,
          createdAt: body.created_at ?? null,
          updatedAt: body.updated_at ?? null,
          closedAt: body.closed_at ?? null,
          commentCount: boundedCount(body.comments),
          labels: pullRequestLabels(body.labels),
          assignees: issueAssignees(body.assignees),
          milestone: boundedText(body.milestone?.title),
        };
      }),
    ),
    Match.when({ kind: "file" }, (value) =>
      Effect.gen(function* () {
        const body = yield* HttpClientResponse.schemaBodyJson(FileContent)(response).pipe(
          Effect.catchTag("ParseError", () =>
            Effect.fail(
              new ExternalReferenceNotFound({
                message: "Reference was not found or is inaccessible",
              }),
            ),
          ),
        );

        yield* requireIdentity(body.type === "file" && body.path === value.path);

        const lastCommitAt = yield* readFileLastCommit({
          path: value.path,
          ref: value.ref,
          repoUrl,
        });

        return {
          ...value,
          title: body.name,
          description: null,
          sha: boundedText(body.sha),
          size: boundedCount(body.size),
          language: githubFileLanguage(value.path),
          htmlUrl: body.html_url ?? null,
          lastCommitAt,
        };
      }),
    ),
    Match.when({ kind: "workflow" }, (value) =>
      Effect.gen(function* () {
        const body = yield* HttpClientResponse.schemaBodyJson(Workflow)(response);

        yield* requireIdentity(
          String(body.id) === value.workflowId ||
            body.path === `.github/workflows/${value.workflowId}`,
        );

        return {
          ...value,
          title: body.name,
          description: null,
          state: body.state,
          path: body.path,
        };
      }),
    ),
    Match.when({ kind: "run" }, (value) =>
      Effect.gen(function* () {
        const body = yield* HttpClientResponse.schemaBodyJson(Run)(response);

        yield* requireIdentity(
          body.id === value.runId &&
            body.repository.full_name.toLowerCase() === repositoryName &&
            (value.attempt === undefined || body.run_attempt === value.attempt),
        );

        const extras = yield* readRunJobs({
          repoUrl,
          runId: value.runId,
          runAttempt: body.run_attempt,
        });
        const completedAt = body.status === "completed" ? body.updated_at : null;
        const duration = Date.parse(completedAt ?? "") - Date.parse(body.run_started_at ?? "");

        return {
          ...value,
          ...extras,
          ...runActor(body),
          title: body.display_title || body.head_commit?.message.split("\n")[0] || value.identifier,
          description: null,
          workflowName: body.name,
          startedAt: body.run_started_at,
          completedAt,
          durationMs: Number.isSafeInteger(duration) && duration >= 0 ? duration : null,
          pullRequest: body.pull_requests[0]?.number ?? null,
          attempt: body.run_attempt,
          headCommitMessage: githubCommitMessage(body.head_commit),
          runNumber: body.run_number,
          status: body.status,
          conclusion: body.conclusion,
          event: body.event,
          headBranch: body.head_branch,
          headSha: body.head_sha,
          updatedAt: body.updated_at,
        };
      }),
    ),
    Match.when({ kind: "job" }, (value) =>
      Effect.gen(function* () {
        const body = yield* HttpClientResponse.schemaBodyJson(GithubJobResponse)(response);

        yield* requireIdentity(body.id === value.jobId && body.run_id === value.runId);

        return {
          ...value,
          ...summarizeGithubJob(body),
          ...(yield* readJobWorkflow(repoUrl, value.runId)),
          attempt: body.run_attempt ?? null,
          title: body.name,
          description: null,
          steps:
            body.steps?.map((step) => {
              const duration =
                Date.parse(step.completed_at ?? "") - Date.parse(step.started_at ?? "");
              return {
                number: step.number,
                name: step.name,
                status: step.status,
                conclusion: step.conclusion,
                durationMs: Number.isSafeInteger(duration) && duration >= 0 ? duration : null,
              };
            }) ?? null,
        };
      }),
    ),
    Match.exhaustive,
  );

  return yield* Schema.decodeUnknown(GithubReferenceDetails)(fields);
});
