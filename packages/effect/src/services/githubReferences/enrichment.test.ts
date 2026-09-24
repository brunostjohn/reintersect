import { HttpClient, HttpClientResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { readChecks } from "./checks";
import { readJobWorkflow, readRepositoryExtras, readRunJobs } from "./enrichment";

interface FixtureResponse {
  readonly body?: unknown;
  readonly status?: number;
  readonly headers?: Record<string, string>;
}

const client = (respond: (url: string) => FixtureResponse) =>
  HttpClient.make((request) => {
    const response = respond(request.url);

    return Effect.succeed(
      HttpClientResponse.fromWeb(
        request,
        new Response(JSON.stringify(response.body ?? {}), {
          status: response.status ?? 200,
          headers: response.headers,
        }),
      ),
    );
  });

const REPO_URL = "https://api.github.com/repos/acme/widget";

describe("GitHub supplemental reference details", () => {
  it.effect("uses the validated last page as the repository open PR count", () =>
    Effect.gen(function* () {
      const result = yield* readRepositoryExtras(REPO_URL).pipe(
        Effect.provideService(
          HttpClient.HttpClient,
          client((url) =>
            url.endsWith("/readme")
              ? { body: { size: 5, encoding: "base64", content: "aGVsbG8=" } }
              : {
                  body: [{ number: 9 }],
                  headers: {
                    link: '<https://api.github.com/repos/acme/widget/pulls?state=open&per_page=1&page=17>; rel="last"',
                  },
                },
          ),
        ),
      );

      expect(result).toEqual({ readmeExcerpt: "hello", openPrCount: 17 });
    }),
  );

  it.effect("does not treat issue totals or an untrusted pagination link as PR counts", () =>
    Effect.gen(function* () {
      const result = yield* readRepositoryExtras(REPO_URL).pipe(
        Effect.provideService(
          HttpClient.HttpClient,
          client((url) =>
            url.endsWith("/readme")
              ? { status: 404 }
              : {
                  body: [{ number: 9 }],
                  headers: {
                    link: '<https://evil.test/pulls?state=open&per_page=1&page=17>; rel="last"',
                  },
                },
          ),
        ),
      );

      expect(result).toEqual({ readmeExcerpt: null, openPrCount: null });
    }),
  );

  it.effect("combines completed checks with legacy status failures", () =>
    Effect.gen(function* () {
      const result = yield* readChecks(REPO_URL, "abc").pipe(
        Effect.provideService(
          HttpClient.HttpClient,
          client((url) => {
            if (url.includes("/actions/runs?")) return { status: 404 };

            return url.includes("check-runs")
              ? {
                  body: {
                    total_count: 2,
                    check_runs: [
                      { status: "completed", conclusion: "success" },
                      { status: "in_progress", conclusion: null },
                    ],
                  },
                }
              : { body: { total_count: 1, statuses: [{ state: "failure" }] } };
          }),
        ),
      );

      expect(result).toEqual({ total: 3, failing: 1, running: 1, runUrl: null });
    }),
  );

  it.effect("does not publish a complete check total from a truncated response", () =>
    Effect.gen(function* () {
      const result = yield* readChecks(REPO_URL, "abc").pipe(
        Effect.provideService(
          HttpClient.HttpClient,
          client((url) =>
            url.includes("check-runs")
              ? { body: { total_count: 101, check_runs: [] } }
              : { body: { total_count: 0, statuses: [] } },
          ),
        ),
      );

      expect(result).toBeNull();
    }),
  );

  it.effect(
    "requests jobs only from the actual run attempt and marks forbidden jobs unavailable",
    () =>
      Effect.gen(function* () {
        const result = yield* readRunJobs({ repoUrl: REPO_URL, runId: 7, runAttempt: 3 }).pipe(
          Effect.provideService(
            HttpClient.HttpClient,
            client((url) => {
              expect(url).toBe(
                "https://api.github.com/repos/acme/widget/actions/runs/7/attempts/3/jobs?per_page=100",
              );

              return { status: 403 };
            }),
          ),
        );

        expect(result).toEqual({ jobs: [], totalJobs: null, jobsUnavailable: true });
      }),
  );

  it.effect("reports failed steps and elapsed time for jobs in the selected attempt", () =>
    Effect.gen(function* () {
      const result = yield* readRunJobs({ repoUrl: REPO_URL, runId: 7, runAttempt: 3 }).pipe(
        Effect.provideService(
          HttpClient.HttpClient,
          client(() => ({
            body: {
              total_count: 1,
              jobs: [
                {
                  id: 8,
                  run_id: 7,
                  name: "Tests",
                  status: "completed",
                  conclusion: "failure",
                  started_at: "2026-09-21T10:00:00Z",
                  completed_at: "2026-09-21T10:01:00Z",
                  steps: [
                    {
                      number: 1,
                      name: "Run tests",
                      status: "completed",
                      conclusion: "failure",
                      started_at: null,
                      completed_at: null,
                    },
                  ],
                },
              ],
            },
          })),
        ),
      );

      expect(result).toMatchObject({
        totalJobs: 1,
        jobsUnavailable: false,
        jobs: [{ jobId: 8, durationMs: 60_000, failedStep: "Run tests" }],
      });
    }),
  );

  it.effect("retains jobs beyond the old five-row preview limit", () =>
    Effect.gen(function* () {
      const result = yield* readRunJobs({ repoUrl: REPO_URL, runId: 7, runAttempt: 3 }).pipe(
        Effect.provideService(
          HttpClient.HttpClient,
          client(() => ({
            body: {
              total_count: 22,
              jobs: Array.from({ length: 22 }, (_, index) => ({
                id: index + 1,
                run_id: 7,
                name: `Job ${index + 1}`,
                status: "completed",
                conclusion: "success",
                started_at: null,
                completed_at: null,
              })),
            },
          })),
        ),
      );
      expect(result).toMatchObject({ totalJobs: 22, jobsUnavailable: false });
      expect(result.jobs).toHaveLength(22);
    }),
  );

  it.effect("anchors single jobs to their verified parent workflow", () =>
    Effect.gen(function* () {
      const result = yield* readJobWorkflow(REPO_URL, 7).pipe(
        Effect.provideService(
          HttpClient.HttpClient,
          client((url) => {
            expect(url).toBe("https://api.github.com/repos/acme/widget/actions/runs/7");

            return {
              body: {
                id: 7,
                name: "Continuous integration",
                run_number: 50,
                head_commit: { message: "Fix upload\nDetails" },
                repository: { full_name: "acme/widget" },
              },
            };
          }),
        ),
      );

      expect(result).toEqual({
        workflowName: "Continuous integration",
        runNumber: 50,
        headCommitMessage: "Fix upload\nDetails",
      });
    }),
  );

  it.effect("leaves the parent commit summary empty when the run omits it", () =>
    Effect.gen(function* () {
      const result = yield* readJobWorkflow(REPO_URL, 7).pipe(
        Effect.provideService(
          HttpClient.HttpClient,
          client(() => ({
            body: {
              id: 7,
              name: "Continuous integration",
              run_number: 50,
              repository: { full_name: "acme/widget" },
            },
          })),
        ),
      );

      expect(result).toEqual({
        workflowName: "Continuous integration",
        runNumber: 50,
        headCommitMessage: null,
      });
    }),
  );

  it.effect("leaves inaccessible or mismatched parent workflow metadata empty", () =>
    Effect.gen(function* () {
      yield* Effect.forEach(
        [
          { status: 404 },
          {
            body: {
              id: 99,
              name: "Other",
              run_number: 50,
              repository: { full_name: "acme/widget" },
            },
          },
          {
            body: {
              id: 7,
              name: "Other",
              run_number: 50,
              repository: { full_name: "someone/else" },
            },
          },
        ],
        (response) =>
          Effect.gen(function* () {
            const result = yield* readJobWorkflow(REPO_URL, 7).pipe(
              Effect.provideService(
                HttpClient.HttpClient,
                client(() => response),
              ),
            );

            expect(result).toEqual({
              workflowName: null,
              runNumber: null,
              headCommitMessage: null,
            });
          }),
      );
    }),
  );

  it.effect("preserves rate limits from supplemental reads", () =>
    Effect.gen(function* () {
      const result = yield* readRepositoryExtras(REPO_URL).pipe(
        Effect.provideService(
          HttpClient.HttpClient,
          client(() => ({ status: 429 })),
        ),
        Effect.flip,
      );

      expect(result._tag).toBe("ExternalReferenceRateLimited");
    }),
  );
});
