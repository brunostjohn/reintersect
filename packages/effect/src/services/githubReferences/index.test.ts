import {
  FetchHttpClient,
  HttpClient,
  type HttpClientRequest,
  HttpClientResponse,
} from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Cause, Effect, Exit, Fiber, Layer, Option, TestClock } from "effect";
import { parseGithubReferenceUrl } from "#schema/externalReferences/github";
import { WorkspaceIntegrations } from "#services/workspaceIntegrations/context";
import { GithubReferences } from "./index";

const WORKFLOW = { id: 42, name: "CI", path: ".github/workflows/ci.yml", state: "active" };
const REPOSITORY = {
  full_name: "acme/repo",
  description: "Internal docs",
  private: true,
  default_branch: "dev",
  language: "TypeScript",
  archived: false,
  pushed_at: "2026-09-21T00:00:00Z",
  updated_at: "2026-09-21T00:00:00Z",
};
const PR = {
  number: 12,
  title: "Fix upload",
  body: "Details",
  state: "closed",
  merged: true,
  draft: false,
  user: { login: "author" },
  base: { ref: "dev", repo: { full_name: "acme/repo" } },
  head: { ref: "fix", sha: "a".repeat(40) },
  additions: 30,
  deletions: 4,
  changed_files: 2,
  updated_at: "2026-09-21T00:00:00Z",
};
const RUN = {
  id: 123,
  name: "CI",
  display_title: "Custom run label",
  run_number: 50,
  run_attempt: 2,
  status: "completed",
  conclusion: "success",
  event: "push",
  head_branch: "dev",
  head_sha: "a".repeat(40),
  updated_at: "2026-09-21T00:02:00Z",
  run_started_at: "2026-09-21T00:00:00Z",
  actor: { login: "author" },
  head_commit: { message: "Fix upload" },
  pull_requests: [],
  repository: { full_name: "acme/repo" },
};
const JOB = {
  id: 456,
  run_id: 123,
  name: "Test",
  status: "completed",
  conclusion: "failure",
  started_at: "2026-09-21T00:00:00Z",
  completed_at: "2026-09-21T00:01:00Z",
  steps: [
    {
      name: "Unit tests",
      status: "completed",
      conclusion: "failure",
      number: 1,
      started_at: "2026-09-21T10:00:00Z",
      completed_at: "2026-09-21T10:01:00Z",
    },
  ],
};

interface FixtureOptions {
  readonly body?: unknown;
  readonly parentRun?: typeof RUN;
  readonly status?: number;
  readonly headers?: Record<string, string>;
  readonly connection?:
    | "missing"
    | "inactive"
    | "revoked"
    | "suspended"
    | "expired"
    | "unknown_expiry";
  readonly onRequest?: (request: HttpClientRequest.HttpClientRequest) => void;
  readonly stall?: boolean;
}

const fixture = (options: FixtureOptions) => {
  const expiresAt = new Date(options.connection === "expired" ? -1 : 9_999_999_999_999);
  const integration = {
    status: options.connection === "inactive" ? "Disconnected" : "Active",
    githubProviderSpecifics: {
      accessToken: "workspace-secret",
      expiresAt: options.connection === "unknown_expiry" ? null : expiresAt,
      revokedAt: options.connection === "revoked" ? new Date(0) : null,
      suspendedAt: options.connection === "suspended" ? new Date(0) : null,
    },
  };

  return Layer.mergeAll(
    Layer.succeed(PrismaService, {
      workspaceIntegration: {
        findUnique: (args: unknown) => {
          expect(args).toEqual({
            where: { organizationId_provider: { organizationId: "org_1", provider: "Github" } },
            include: { githubProviderSpecifics: true },
          });
          return Effect.succeed(options.connection === "missing" ? null : integration);
        },
      },
    } as never),
    Layer.succeed(WorkspaceIntegrations, {
      begin: () => Effect.die("Unused"),
      complete: () => Effect.die("Unused"),
      findSetup: () => Effect.succeed(Option.none()),
      reconcileWebhook: () => Effect.succeed({ reconciled: 0 }),
      ensureFreshForOrg: (args) => {
        expect(args).toEqual({ orgId: "org_1", providers: ["Github"] });
        return Effect.succeed([]);
      },
    }),
    Layer.succeed(
      HttpClient.HttpClient,
      HttpClient.make((request) =>
        Effect.gen(function* () {
          options.onRequest?.(request);
          expect(request.headers.authorization).toBe("Bearer workspace-secret");
          const init = yield* Effect.serviceOption(FetchHttpClient.RequestInit);
          expect(Option.getOrThrow(init).redirect).toBe("manual");
          if (options.stall) return yield* Effect.never;

          const isJobs = request.url.includes("/jobs?");
          const optionalMissing = /\/(readme|pulls\?|commits\/)/.test(request.url);
          const primaryBody =
            options.parentRun && request.url.endsWith("/actions/runs/123")
              ? options.parentRun
              : (options.body ?? WORKFLOW);
          const body = isJobs ? { total_count: 1, jobs: [JOB] } : primaryBody;

          return HttpClientResponse.fromWeb(
            request,
            new Response(JSON.stringify(body), {
              status: optionalMissing ? 404 : (options.status ?? 200),
              headers: { "content-type": "application/json", ...options.headers },
            }),
          );
        }),
      ),
    ),
  );
};

const resolve = (path: string, options: FixtureOptions = {}) =>
  Effect.gen(function* () {
    const service = yield* GithubReferences;
    const target = parseGithubReferenceUrl(`https://github.com/acme/repo${path}`);

    if (!target) return yield* Effect.die("Invalid fixture URL");
    return yield* service.resolve({ orgId: "org_1", target });
  }).pipe(Effect.provide(GithubReferences.Default.pipe(Layer.provide(fixture(options)))));

const expectFailure = <A, E>(exit: Exit.Exit<A, E>, tag: string) => {
  expect(Exit.isFailure(exit)).toBe(true);
  if (Exit.isFailure(exit))
    expect(Option.getOrThrow(Cause.failureOption(exit.cause))).toMatchObject({ _tag: tag });
  expect(JSON.stringify(exit)).not.toContain("workspace-secret");
};

describe("GitHub reference resolution", () => {
  it.effect("resolves workflow metadata under the authenticated workspace", () =>
    Effect.gen(function* () {
      const result = yield* resolve("/actions/workflows/ci.yml", {
        onRequest: (request) => {
          expect(request.url).toBe(
            "https://api.github.com/repos/acme/repo/actions/workflows/ci.yml",
          );
        },
      });
      expect(result).toMatchObject({
        provider: "github",
        kind: "workflow",
        title: "CI",
        state: "active",
      });
    }),
  );

  it.effect("resolves repository and PR details when optional resources are inaccessible", () =>
    Effect.gen(function* () {
      const repo = yield* resolve("", { body: REPOSITORY });
      const pr = yield* resolve("/pull/12#discussion", { body: PR });
      expect(repo).toMatchObject({ kind: "repository", private: true, defaultBranch: "dev" });
      expect(pr).toMatchObject({
        kind: "pull_request",
        state: "merged",
        additions: 30,
        url: "https://github.com/acme/repo/pull/12#discussion",
      });
    }),
  );

  it.effect("resolves the requested run attempt and verifies job membership", () =>
    Effect.gen(function* () {
      const run = yield* resolve("/actions/runs/123/attempts/2", { body: RUN });
      const job = yield* resolve("/actions/runs/123/job/456", { body: JOB, parentRun: RUN });
      expect(run).toMatchObject({
        kind: "run",
        runNumber: 50,
        workflowName: "CI",
        title: "Custom run label",
        jobs: [{ name: "Test" }],
      });
      expect(job).toMatchObject({
        kind: "job",
        title: "Test",
        durationMs: 60_000,
        failedStep: "Unit tests",
        steps: [
          {
            number: 1,
            name: "Unit tests",
            status: "completed",
            conclusion: "failure",
            durationMs: 60_000,
          },
        ],
      });
      const exit = yield* resolve("/actions/runs/123/job/456", {
        body: { ...JOB, run_id: 999 },
      }).pipe(Effect.exit);
      expectFailure(exit, "ExternalReferenceNotFound");
    }),
  );

  it.effect("resolves queued and skipped steps without timestamps", () =>
    Effect.gen(function* () {
      const job = yield* resolve("/actions/runs/123/job/456", {
        parentRun: RUN,
        body: {
          ...JOB,
          status: "in_progress",
          conclusion: null,
          completed_at: null,
          steps: [
            { number: 1, name: "Waiting", status: "queued", conclusion: null },
            { number: 2, name: "Optional", status: "completed", conclusion: "skipped" },
          ],
        },
      });

      expect(job).toMatchObject({
        kind: "job",
        status: "in_progress",
        steps: [
          { name: "Waiting", status: "queued", durationMs: null },
          { name: "Optional", conclusion: "skipped", durationMs: null },
        ],
      });
    }),
  );

  it.effect("falls back to the commit summary when a run has no display title", () =>
    Effect.gen(function* () {
      const run = yield* resolve("/actions/runs/123", {
        body: { ...RUN, display_title: "", head_commit: { message: "Commit summary\nDetails" } },
      });

      expect(run.title).toBe("Commit summary");
    }),
  );

  it.effect("rejects stale resource identities", () =>
    Effect.gen(function* () {
      for (const [path, body] of [
        ["", { ...REPOSITORY, full_name: "other/repo" }],
        ["/pull/12", { ...PR, number: 13 }],
        ["/actions/workflows/ci.yml", { ...WORKFLOW, path: ".github/workflows/other.yml" }],
        ["/actions/runs/123/attempts/1", RUN],
      ] as const) {
        expectFailure(
          yield* resolve(path, { body }).pipe(Effect.exit),
          "ExternalReferenceNotFound",
        );
      }
    }),
  );

  it.effect("does not send requests with missing, revoked, suspended or expired connections", () =>
    Effect.gen(function* () {
      for (const connection of [
        "missing",
        "inactive",
        "revoked",
        "suspended",
        "expired",
        "unknown_expiry",
      ] as const) {
        const exit = yield* resolve("/actions/workflows/ci.yml", {
          connection,
          onRequest: () => {
            throw new Error("Unexpected HTTP request");
          },
        }).pipe(Effect.exit);
        expectFailure(
          exit,
          connection === "expired" || connection === "unknown_expiry"
            ? "ExternalReferenceUnavailable"
            : "ExternalReferenceDisconnected",
        );
      }
    }),
  );

  it.effect("maps access, rate-limit, redirect and malformed-response failures", () =>
    Effect.gen(function* () {
      for (const [status, tag] of [
        [401, "ExternalReferenceDisconnected"],
        [403, "ExternalReferenceNotFound"],
        [404, "ExternalReferenceNotFound"],
        [429, "ExternalReferenceRateLimited"],
        [301, "ExternalReferenceUnavailable"],
        [500, "ExternalReferenceUnavailable"],
      ] as const) {
        expectFailure(
          yield* resolve("/actions/workflows/ci.yml", { status }).pipe(Effect.exit),
          tag,
        );
      }
      expectFailure(
        yield* resolve("/actions/workflows/ci.yml", {
          body: { private: "provider error text" },
        }).pipe(Effect.exit),
        "ExternalReferenceUnavailable",
      );
      const limit = yield* resolve("/actions/workflows/ci.yml", {
        status: 403,
        headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "120" },
      }).pipe(Effect.flip);
      expect(limit).toMatchObject({ _tag: "ExternalReferenceRateLimited", retryAt: 120_000 });
    }),
  );

  it.effect("recognizes secondary throttling without rate-limit headers", () =>
    Effect.gen(function* () {
      const limit = yield* resolve("/actions/workflows/ci.yml", {
        status: 403,
        headers: { "x-ratelimit-remaining": "4999", "x-ratelimit-reset": "3600" },
        body: {
          message:
            "You have exceeded a secondary rate limit. Please wait a few minutes before you try again.",
        },
      }).pipe(Effect.flip);

      expect(limit).toMatchObject({ _tag: "ExternalReferenceRateLimited", retryAt: 60_000 });
      expect(JSON.stringify(limit)).not.toContain("You have exceeded");
    }),
  );

  it.effect("does not mistake permission failures for throttling", () =>
    Effect.gen(function* () {
      for (const body of [
        { message: "Resource not accessible by integration" },
        { message: 123 },
      ]) {
        expectFailure(
          yield* resolve("/actions/workflows/ci.yml", { status: 403, body }).pipe(Effect.exit),
          "ExternalReferenceNotFound",
        );
      }
    }),
  );

  it.effect("times out stalled provider calls", () =>
    Effect.gen(function* () {
      const fiber = yield* resolve("/actions/workflows/ci.yml", { stall: true }).pipe(Effect.fork);
      yield* TestClock.adjust("11 seconds");
      expectFailure(yield* Fiber.await(fiber), "ExternalReferenceUnavailable");
    }),
  );
});
