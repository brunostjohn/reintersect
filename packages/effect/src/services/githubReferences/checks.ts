import { HttpClient, HttpClientResponse } from "@effect/platform";
import { Array, Effect, Order, Schema } from "effect";
import { readGithubReferenceResponse } from "./http";

const NullableText = Schema.NullOr(Schema.String);

export const readChecks = Effect.fn("GithubReferences.readChecks")(function* (
  repoUrl: string,
  headSha: string,
) {
  const client = yield* HttpClient.HttpClient;

  const checks = yield* client
    .get(`${repoUrl}/commits/${encodeURIComponent(headSha)}/check-runs?per_page=100`)
    .pipe(
      Effect.flatMap(readGithubReferenceResponse),
      Effect.flatMap(
        HttpClientResponse.schemaBodyJson(
          Schema.Struct({
            total_count: Schema.NonNegativeInt,
            check_runs: Schema.Array(
              Schema.Struct({
                status: Schema.String,
                conclusion: NullableText,
                check_suite: Schema.optional(
                  Schema.NullOr(
                    Schema.Struct({
                      id: Schema.Number.pipe(
                        Schema.int(),
                        Schema.positive(),
                        Schema.filter(Number.isSafeInteger),
                      ),
                    }),
                  ),
                ),
              }),
            ),
          }),
        ),
      ),
    );
  const response = yield* client
    .get(`${repoUrl}/commits/${encodeURIComponent(headSha)}/status?per_page=100`)
    .pipe(Effect.flatMap(readGithubReferenceResponse));
  const statuses = yield* HttpClientResponse.schemaBodyJson(
    Schema.Struct({
      total_count: Schema.NonNegativeInt,
      statuses: Schema.Array(Schema.Struct({ state: Schema.String })),
    }),
  )(response);

  if (
    checks.total_count !== checks.check_runs.length ||
    statuses.total_count !== statuses.statuses.length ||
    /rel="next"/.test(response.headers.link ?? "")
  )
    return null;

  const runUrl = yield* client
    .get(`${repoUrl}/actions/runs?head_sha=${encodeURIComponent(headSha)}&per_page=100`)
    .pipe(
      Effect.flatMap(readGithubReferenceResponse),
      Effect.flatMap(
        HttpClientResponse.schemaBodyJson(
          Schema.Struct({
            total_count: Schema.NonNegativeInt,
            workflow_runs: Schema.Array(
              Schema.Struct({
                id: Schema.Int.pipe(Schema.positive(), Schema.filter(Number.isSafeInteger)),
                check_suite_id: Schema.optional(
                  Schema.NullOr(
                    Schema.Int.pipe(Schema.positive(), Schema.filter(Number.isSafeInteger)),
                  ),
                ),
                head_sha: Schema.String,
                created_at: Schema.String,
                repository: Schema.Struct({ full_name: Schema.String }),
              }),
            ),
          }),
        ),
      ),
      Effect.map((body) => {
        if (body.total_count > body.workflow_runs.length) return null;

        const repoName = repoUrl.slice("https://api.github.com/repos/".length);
        const [latest] = Array.sort(
          body.workflow_runs.filter(
            (run) =>
              run.head_sha === headSha &&
              run.check_suite_id != null &&
              checks.check_runs.some((check) => check.check_suite?.id === run.check_suite_id) &&
              run.repository.full_name.toLowerCase() === repoName.toLowerCase() &&
              Number.isFinite(Date.parse(run.created_at)),
          ),
          (left: (typeof body.workflow_runs)[number], right: (typeof body.workflow_runs)[number]) =>
            Order.number(Date.parse(right.created_at), Date.parse(left.created_at)) ||
            Order.number(right.id, left.id),
        );

        return latest ? `https://github.com/${repoName}/actions/runs/${latest.id}` : null;
      }),
      Effect.catchTag("ExternalReferenceNotFound", () => Effect.succeed(null)),
    );

  return {
    runUrl,
    total: checks.total_count + statuses.total_count,
    failing:
      checks.check_runs.filter((check) =>
        [
          "failure",
          "timed_out",
          "cancelled",
          "action_required",
          "startup_failure",
          "stale",
        ].includes(check.conclusion ?? ""),
      ).length +
      statuses.statuses.filter((status) => ["failure", "error"].includes(status.state)).length,
    running:
      checks.check_runs.filter((check) => check.status !== "completed").length +
      statuses.statuses.filter((status) => status.state === "pending").length,
  };
});
