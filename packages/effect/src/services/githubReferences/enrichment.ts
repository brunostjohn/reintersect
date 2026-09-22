import type { ReadRunJobsOptions } from "./types";
import { HttpClient, HttpClientResponse } from "@effect/platform";
import { Array, Effect, Either, Encoding, Schema } from "effect";
import { readGithubReferenceResponse } from "./http";

const NullableText = Schema.NullOr(Schema.String);

export const GithubJobResponse = Schema.Struct({
  id: Schema.NonNegativeInt,
  run_id: Schema.NonNegativeInt,
  name: Schema.String,
  status: Schema.String,
  conclusion: NullableText,
  started_at: NullableText,
  completed_at: NullableText,
  steps: Schema.optional(
    Schema.Array(
      Schema.Struct({
        number: Schema.Int.pipe(Schema.positive()),
        name: Schema.String,
        status: Schema.String,
        conclusion: NullableText,
        started_at: Schema.optional(NullableText),
        completed_at: Schema.optional(NullableText),
      }),
    ),
  ),
});

export const summarizeGithubJob = (job: typeof GithubJobResponse.Type) => {
  const duration = Date.parse(job.completed_at ?? "") - Date.parse(job.started_at ?? "");

  return {
    jobId: job.id,
    name: job.name,
    status: job.status,
    conclusion: job.conclusion,
    startedAt: job.started_at,
    completedAt: job.completed_at,
    durationMs: Number.isSafeInteger(duration) && duration >= 0 ? duration : null,
    failedStep: job.steps?.find((step) => step.conclusion === "failure")?.name ?? null,
  };
};

export const readRepositoryExtras = Effect.fn("GithubReferences.readRepositoryExtras")(function* (
  repoUrl: string,
) {
  const client = yield* HttpClient.HttpClient;

  const readmeExcerpt = yield* client.get(`${repoUrl}/readme`).pipe(
    Effect.flatMap(readGithubReferenceResponse),
    Effect.flatMap(
      HttpClientResponse.schemaBodyJson(
        Schema.Struct({
          size: Schema.NonNegativeInt,
          encoding: Schema.String,
          content: Schema.String,
        }),
      ),
    ),
    Effect.map((body) => {
      if (body.size > 100_000 || body.encoding !== "base64") return null;

      return (
        Either.getOrNull(Encoding.decodeBase64String(body.content.replace(/\s/g, "")))?.slice(
          0,
          4000,
        ) ?? null
      );
    }),
    Effect.catchTag("ExternalReferenceNotFound", () => Effect.succeed(null)),
  );
  const openPrCount = yield* Effect.gen(function* () {
    const response = yield* client
      .get(`${repoUrl}/pulls?state=open&per_page=1`)
      .pipe(Effect.flatMap(readGithubReferenceResponse));
    const pulls = yield* HttpClientResponse.schemaBodyJson(
      Schema.Array(Schema.Struct({ number: Schema.NonNegativeInt })).pipe(Schema.maxItems(1)),
    )(response);
    const links = response.headers.link;

    if (!links) return pulls.length;

    const last = links.match(/<([^>]+)>;\s*rel="last"/);

    if (!last?.[1]) return /rel="next"/.test(links) ? null : pulls.length;

    const url = yield* Effect.try(() => new URL(last[1] ?? "")).pipe(Effect.option);

    if (url._tag === "None") return null;

    const expected = new URL(`${repoUrl}/pulls`);
    const page = Number(url.value.searchParams.get("page"));

    return url.value.origin === expected.origin &&
      url.value.pathname === expected.pathname &&
      url.value.searchParams.get("per_page") === "1" &&
      url.value.searchParams.get("state") === "open" &&
      Number.isSafeInteger(page) &&
      page > 0
      ? page
      : null;
  }).pipe(Effect.catchTag("ExternalReferenceNotFound", () => Effect.succeed(null)));

  return { readmeExcerpt, openPrCount };
});

export const readRunJobs = Effect.fn("GithubReferences.readRunJobs")(function* ({
  repoUrl,
  runId,
  runAttempt,
}: ReadRunJobsOptions) {
  const client = yield* HttpClient.HttpClient;

  const unavailable = { jobs: [], totalJobs: null, jobsUnavailable: true };
  return yield* client
    .get(`${repoUrl}/actions/runs/${runId}/attempts/${runAttempt}/jobs?per_page=100`)
    .pipe(
      Effect.flatMap(readGithubReferenceResponse),
      Effect.flatMap(
        HttpClientResponse.schemaBodyJson(
          Schema.Struct({
            total_count: Schema.NonNegativeInt,
            jobs: Schema.Array(GithubJobResponse),
          }),
        ),
      ),
      Effect.map((body) =>
        body.jobs.every((job) => job.run_id === runId)
          ? {
              jobs: Array.take(body.jobs, 100).map(summarizeGithubJob),
              totalJobs: body.total_count,
              jobsUnavailable: false,
            }
          : unavailable,
      ),
      Effect.catchTag("ExternalReferenceNotFound", () => Effect.succeed(unavailable)),
    );
});

export const readJobWorkflow = Effect.fn("GithubReferences.readJobWorkflow")(function* (
  repoUrl: string,
  runId: number,
) {
  const client = yield* HttpClient.HttpClient;

  return yield* client.get(`${repoUrl}/actions/runs/${runId}`).pipe(
    Effect.flatMap(readGithubReferenceResponse),
    Effect.flatMap(
      HttpClientResponse.schemaBodyJson(
        Schema.Struct({
          id: Schema.Int,
          name: NullableText,
          run_number: Schema.Int.pipe(Schema.positive(), Schema.filter(Number.isSafeInteger)),
          repository: Schema.Struct({ full_name: Schema.String }),
        }),
      ),
    ),
    Effect.map((body) =>
      body.id === runId &&
      body.repository.full_name.toLowerCase() ===
        repoUrl.slice("https://api.github.com/repos/".length).toLowerCase()
        ? { workflowName: body.name, runNumber: body.run_number }
        : { workflowName: null, runNumber: null },
    ),
    Effect.catchTag("ExternalReferenceNotFound", () =>
      Effect.succeed({ workflowName: null, runNumber: null }),
    ),
  );
});
