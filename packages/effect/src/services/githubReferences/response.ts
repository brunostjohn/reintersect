import { HttpClientResponse } from "@effect/platform";
import { Effect, Match, Schema } from "effect";
import {
  GithubReferenceDetails,
  type GithubReferenceTarget,
} from "#schema/externalReferences/github";
import { ExternalReferenceNotFound } from "#schema/externalReferences/index";
import { readChecks } from "./checks";
import {
  GithubJobResponse,
  readJobWorkflow,
  readRepositoryExtras,
  readRunJobs,
  summarizeGithubJob,
} from "./enrichment";

const NullableText = Schema.NullOr(Schema.String);
const Actor = Schema.NullOr(Schema.Struct({ login: Schema.String }));
const Repository = Schema.Struct({
  full_name: Schema.String,
  description: NullableText,
  private: Schema.Boolean,
  default_branch: Schema.String,
  language: NullableText,
  pushed_at: NullableText,
  updated_at: Schema.String,
  archived: Schema.Boolean,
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
  run_started_at: NullableText,
  head_commit: Schema.NullOr(Schema.Struct({ message: Schema.String })),
  pull_requests: Schema.Array(Schema.Struct({ number: Schema.Int })),
});

export const githubReferenceEndpoint = (target: GithubReferenceTarget) => {
  const repo = `/repos/${encodeURIComponent(target.owner)}/${encodeURIComponent(target.repo)}`;

  return Match.value(target).pipe(
    Match.when({ kind: "repository" }, () => repo),
    Match.when({ kind: "pull_request" }, (value) => `${repo}/pulls/${value.number}`),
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

        return {
          ...value,
          checks,
          title: body.title,
          description: body.body,
          state: body.merged ? "merged" : body.state,
          draft: body.draft,
          author: body.user?.login ?? null,
          baseBranch: body.base.ref,
          headBranch: body.head.ref,
          additions: body.additions,
          deletions: body.deletions,
          changedFiles: body.changed_files,
          updatedAt: body.updated_at,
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
          title: body.display_title || body.head_commit?.message.split("\n")[0] || value.identifier,
          description: null,
          workflowName: body.name,
          actor: body.actor?.login ?? null,
          startedAt: body.run_started_at,
          completedAt,
          durationMs: Number.isSafeInteger(duration) && duration >= 0 ? duration : null,
          pullRequest: body.pull_requests[0]?.number ?? null,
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
