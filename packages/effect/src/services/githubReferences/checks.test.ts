import { HttpClient, HttpClientResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { readChecks } from "./checks";

const RUN = {
  id: 123,
  check_suite_id: 456,
  head_sha: "abc",
  created_at: "2026-09-21T12:00:00Z",
  repository: { full_name: "acme/widgets" },
  html_url: "https://attacker.example/not-used",
};

interface FixtureOptions {
  readonly runs?: ReadonlyArray<
    Omit<typeof RUN, "check_suite_id"> & { readonly check_suite_id?: number | null }
  >;
  readonly checkSuiteIds?: ReadonlyArray<number | null | undefined>;
  readonly totalCount?: number;
  readonly status?: number;
}

const read = (options: FixtureOptions = {}) =>
  readChecks("https://api.github.com/repos/acme/widgets", "abc").pipe(
    Effect.provideService(
      HttpClient.HttpClient,
      HttpClient.make((request) => {
        const runs = options.runs ?? [RUN];
        const checks = (options.checkSuiteIds ?? [456]).map((id) => ({
          status: "completed",
          conclusion: "success",
          ...(id !== undefined && { check_suite: id === null ? null : { id } }),
        }));
        const body = request.url.includes("check-runs")
          ? { total_count: checks.length, check_runs: checks }
          : { total_count: 0, statuses: [] };
        const isRuns = request.url.includes("/actions/runs?");

        if (isRuns)
          expect(request.url).toBe(
            "https://api.github.com/repos/acme/widgets/actions/runs?head_sha=abc&per_page=100",
          );

        return Effect.succeed(
          HttpClientResponse.fromWeb(
            request,
            new Response(
              JSON.stringify(
                isRuns
                  ? { total_count: options.totalCount ?? runs.length, workflow_runs: runs }
                  : body,
              ),
              { status: isRuns ? (options.status ?? 200) : 200 },
            ),
          ),
        );
      }),
    ),
  );

describe("PR checks workflow navigation", () => {
  it.effect("selects the newest associated exact head run and constructs its canonical URL", () =>
    Effect.gen(function* () {
      const result = yield* read({
        checkSuiteIds: [456, 457],
        runs: [RUN, { ...RUN, id: 124, check_suite_id: 457, created_at: "2026-09-21T13:00:00Z" }],
      });

      expect(result).toEqual({
        total: 2,
        failing: 0,
        running: 0,
        runUrl: "https://github.com/acme/widgets/actions/runs/124",
      });
    }),
  );

  it.effect("ignores newer workflows not represented in the displayed check suites", () =>
    Effect.gen(function* () {
      const result = yield* read({
        runs: [RUN, { ...RUN, id: 999, check_suite_id: 999, created_at: "2026-09-21T14:00:00Z" }],
      });

      expect(result?.runUrl).toBe("https://github.com/acme/widgets/actions/runs/123");
    }),
  );

  it.effect("falls back to PR checks when either side lacks check-suite identity", () =>
    Effect.forEach(
      [
        { checkSuiteIds: [undefined] },
        { checkSuiteIds: [null] },
        { runs: [{ ...RUN, check_suite_id: undefined }] },
        { runs: [{ ...RUN, check_suite_id: null }] },
      ],
      (options) =>
        Effect.gen(function* () {
          const result = yield* read(options);

          expect(result).toEqual({ total: 1, failing: 0, running: 0, runUrl: null });
        }),
    ),
  );

  it.effect("rejects runs for other commits or repositories", () =>
    Effect.gen(function* () {
      const result = yield* read({
        runs: [
          { ...RUN, head_sha: "different" },
          { ...RUN, repository: { full_name: "someone/else" } },
        ],
      });

      expect(result?.runUrl).toBeNull();
      expect(result?.total).toBe(1);
    }),
  );

  it.effect("preserves check counts when navigation is absent, inaccessible, or incomplete", () =>
    Effect.gen(function* () {
      yield* Effect.forEach(
        [{ runs: [] }, { status: 403 }, { status: 404 }, { totalCount: 101 }],
        (options) =>
          Effect.gen(function* () {
            const result = yield* read(options);

            expect(result).toEqual({ total: 1, failing: 0, running: 0, runUrl: null });
          }),
      );
    }),
  );
});
