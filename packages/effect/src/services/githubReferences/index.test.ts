import type { IntegrationSecretBinding } from "#types/integrations";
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
import { sealIntegrationSecrets } from "#services/integrations/secrets";
import { WorkspaceIntegrations } from "#services/workspaceIntegrations/context";
import { AppSecretsEncryptionTestLayer } from "#testFixtures/appSecretsEncryption";
import { GithubReferences } from "./index";

const WORKFLOW = { id: 42, name: "CI", path: ".github/workflows/ci.yml", state: "active" };
const REPOSITORY = {
  full_name: "acme/repo",
  owner: { login: "acme", avatar_url: "https://avatars.githubusercontent.com/u/1" },
  description: "Internal docs",
  private: true,
  default_branch: "dev",
  language: "TypeScript",
  archived: false,
  pushed_at: "2026-09-21T00:00:00Z",
  updated_at: "2026-09-21T00:00:00Z",
  html_url: "https://github.com/acme/repo",
  visibility: "private",
  stargazers_count: 42,
  topics: ["effect", "svelte"],
};
const PR = {
  number: 12,
  title: "Fix upload",
  body: "Details",
  state: "closed",
  merged: true,
  draft: false,
  user: { login: "author", avatar_url: "https://avatars.githubusercontent.com/u/2" },
  base: { ref: "dev", repo: { full_name: "acme/repo" } },
  head: { ref: "fix", sha: "a".repeat(40) },
  additions: 30,
  deletions: 4,
  changed_files: 2,
  updated_at: "2026-09-21T00:00:00Z",
  created_at: "2026-09-20T00:00:00Z",
  merged_at: "2026-09-21T00:00:00Z",
  closed_at: "2026-09-21T00:00:00Z",
  mergeable_state: "clean",
  comments: 3,
  milestone: { title: "Wave one" },
  labels: [
    { name: "bug", color: "eb5757" },
    { name: "chore", color: "not-a-color" },
  ],
  requested_reviewers: [{ login: "reviewer_pending" }, null],
};
const REVIEWS = [
  { state: "COMMENTED", user: { login: "reviewer_a" } },
  { state: "CHANGES_REQUESTED", user: { login: "reviewer_a" } },
  { state: "APPROVED", user: { login: "reviewer_a" } },
  { state: "APPROVED", user: { login: "reviewer_b" } },
  { state: "COMMENTED", user: { login: "reviewer_c" } },
  { state: "PENDING", user: null },
];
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
  actor: { login: "author", avatar_url: "https://avatars.githubusercontent.com/u/3" },
  head_commit: { message: "Fix upload" },
  pull_requests: [],
  repository: { full_name: "acme/repo" },
};
const JOB = {
  id: 456,
  run_id: 123,
  run_attempt: 2,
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
  readonly reviews?: unknown;
  readonly personalToken?: string | null;
  readonly searchIssues?: unknown;
  readonly searchCode?: unknown;
  readonly searchStatus?: number;
  readonly reviewsStatus?: number;
  readonly stall?: boolean;
  readonly accountLabel?: string | null;
  readonly commits?: unknown;
}

const COMMITS = [{ commit: { committer: { date: "2026-09-19T00:00:00Z" } } }];

const ISSUE = {
  number: 42,
  title: "Cap the extraction window",
  body: "b".repeat(1500),
  state: "closed",
  state_reason: "not_planned",
  user: { login: "author", avatar_url: "https://avatars.githubusercontent.com/u/2" },
  labels: [{ name: "bug", color: "eb5757" }],
  assignees: [{ login: "brunostjohn" }, null],
  milestone: { title: "Wave one" },
  comments: 4,
  created_at: "2026-09-20T00:00:00Z",
  updated_at: "2026-09-21T00:00:00Z",
  closed_at: "2026-09-21T00:00:00Z",
  html_url: "https://github.com/acme/repo/issues/42",
  repository_url: "https://api.github.com/repos/acme/repo",
};

const FILE_CONTENT = {
  type: "file",
  name: "index.ts",
  path: "src/index.ts",
  sha: "c".repeat(40),
  size: 2048,
  encoding: "base64",
  content: "bmV2ZXIgc3RvcmVk",
  html_url: "https://github.com/acme/repo/blob/dev/src/index.ts",
};

const EMPTY_SEARCH = { total_count: 0, incomplete_results: false, items: [] };

const REPOSITORIES = [
  {
    repositoryId: "11",
    owner: "acme",
    name: "repo",
    fullName: "acme/repo",
    defaultBranch: "dev",
    private: true,
  },
  {
    repositoryId: "22",
    owner: "acme",
    name: "docs",
    fullName: "acme/docs",
    defaultBranch: "main",
    private: false,
  },
];

const respondToSearch = (url: string, options: FixtureOptions) => {
  if (url.includes("/search/issues"))
    return { body: options.searchIssues ?? EMPTY_SEARCH, status: options.searchStatus ?? 200 };
  if (url.includes("/search/code"))
    return { body: options.searchCode ?? EMPTY_SEARCH, status: options.searchStatus ?? 200 };

  return undefined;
};

const respondToSupplement = (url: string, options: FixtureOptions) => {
  if (url.includes("/reviews?"))
    return { body: options.reviews ?? REVIEWS, status: options.reviewsStatus ?? 200 };
  if (url.includes("/jobs?"))
    return { body: { total_count: 1, jobs: [JOB] }, status: options.status ?? 200 };
  if (url.includes("/commits?"))
    return { body: options.commits ?? COMMITS, status: options.status ?? 200 };
  if (/\/(readme|pulls\?|commits\/)/.test(url))
    return { body: options.body ?? WORKFLOW, status: 404 };

  return undefined;
};

const respond = (url: string, options: FixtureOptions) => {
  const answered = respondToSearch(url, options) ?? respondToSupplement(url, options);

  if (answered) return answered;
  if (options.parentRun && url.endsWith("/actions/runs/123"))
    return { body: options.parentRun, status: options.status ?? 200 };

  return { body: options.body ?? WORKFLOW, status: options.status ?? 200 };
};

const sealedToken = (binding: IntegrationSecretBinding, accessToken: string) =>
  sealIntegrationSecrets(binding, { accessToken }).pipe(Effect.map((sealed) => sealed.accessToken));

const prismaFixture = (options: FixtureOptions) =>
  Effect.gen(function* () {
    const expiresAt = new Date(options.connection === "expired" ? -1 : 9_999_999_999_999);
    const workspaceToken = yield* sealedToken(
      { tier: "workspace", ownerId: "org_1", provider: "Github" },
      "workspace-secret",
    );
    const personalToken = yield* Effect.transposeMapOption(
      Option.fromNullable(options.personalToken),
      (token) => sealedToken({ tier: "member", ownerId: "member_1", provider: "Github" }, token),
    );
    const integration = {
      status: options.connection === "inactive" ? "Disconnected" : "Active",
      githubProviderSpecifics: {
        accessToken: workspaceToken,
        expiresAt: options.connection === "unknown_expiry" ? null : expiresAt,
        revokedAt: options.connection === "revoked" ? new Date(0) : null,
        suspendedAt: options.connection === "suspended" ? new Date(0) : null,
      },
    };

    return {
      integrationConnection: {
        findUnique: () =>
          Effect.succeed(
            Option.match(personalToken, {
              onNone: () => null,
              onSome: (accessToken) => ({
                githubProviderSpecifics: {
                  accessToken,
                  expiresAt: new Date(9_999_999_999_999),
                  revokedAt: null,
                },
              }),
            }),
          ),
      },
      workspaceIntegration: {
        findUnique: (args: unknown) => {
          expect(args).toEqual({
            where: { organizationId_provider: { organizationId: "org_1", provider: "Github" } },
            include: { githubProviderSpecifics: true },
          });
          return Effect.succeed(
            options.connection === "missing"
              ? null
              : {
                  ...integration,
                  accountLabel: "accountLabel" in options ? options.accountLabel : "acme",
                },
          );
        },
      },
    } as never;
  });

const fixture = (options: FixtureOptions) =>
  Layer.mergeAll(
    AppSecretsEncryptionTestLayer,
    Layer.effect(PrismaService, prismaFixture(options)).pipe(
      Layer.provide(AppSecretsEncryptionTestLayer),
    ),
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
          expect(request.headers.authorization).toBe(
            request.url.includes("/search/code") && options.personalToken
              ? `Bearer ${options.personalToken}`
              : "Bearer workspace-secret",
          );
          const init = yield* Effect.serviceOption(FetchHttpClient.RequestInit);
          expect(Option.getOrThrow(init).redirect).toBe("manual");
          if (options.stall) return yield* Effect.never;

          const { body, status } = respond(request.url, options);

          return HttpClientResponse.fromWeb(
            request,
            new Response(JSON.stringify(body), {
              status,
              headers: { "content-type": "application/json", ...options.headers },
            }),
          );
        }),
      ),
    ),
  );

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
      expect(repo).toMatchObject({
        kind: "repository",
        private: true,
        defaultBranch: "dev",
        topics: ["effect", "svelte"],
        stargazers: 42,
        visibility: "private",
        htmlUrl: "https://github.com/acme/repo",
        ownerAvatarUrl: "https://avatars.githubusercontent.com/u/1",
      });
      expect(pr).toMatchObject({
        kind: "pull_request",
        state: "merged",
        authorAvatarUrl: "https://avatars.githubusercontent.com/u/2",
        additions: 30,
        url: "https://github.com/acme/repo/pull/12#discussion",
        createdAt: "2026-09-20T00:00:00Z",
        mergedAt: "2026-09-21T00:00:00Z",
        closedAt: "2026-09-21T00:00:00Z",
        mergeableState: "clean",
        milestone: "Wave one",
        headSha: "a".repeat(40),
        commentCount: 3,
        labels: [
          { name: "bug", color: "eb5757" },
          { name: "chore", color: null },
        ],
        requestedReviewers: ["reviewer_pending"],
      });
    }),
  );

  it.effect("derives the review decision from the latest state of every reviewer", () =>
    Effect.gen(function* () {
      const approved = yield* resolve("/pull/12", { body: PR });

      expect(approved).toMatchObject({
        reviewDecision: "approved",
        reviewers: [
          { login: "reviewer_a", state: "approved" },
          { login: "reviewer_b", state: "approved" },
          { login: "reviewer_c", state: "commented" },
        ],
      });

      const changes = yield* resolve("/pull/12", {
        body: PR,
        reviews: [
          { state: "APPROVED", user: { login: "reviewer_a" } },
          { state: "CHANGES_REQUESTED", user: { login: "reviewer_b" } },
        ],
      });

      expect(changes).toMatchObject({
        reviewDecision: "changes_requested",
        reviewers: [
          { login: "reviewer_a", state: "approved" },
          { login: "reviewer_b", state: "changes_requested" },
        ],
      });

      const requested = yield* resolve("/pull/12", { body: PR, reviews: [] });
      const none = yield* resolve("/pull/12", {
        body: { ...PR, requested_reviewers: [] },
        reviews: [{ state: "DISMISSED", user: { login: "reviewer_a" } }],
      });

      expect(requested).toMatchObject({ reviewDecision: "review_required", reviewers: [] });
      expect(none).toMatchObject({
        reviewDecision: null,
        reviewers: [{ login: "reviewer_a", state: "dismissed" }],
      });
    }),
  );

  it.effect("omits review fields when GitHub refuses or malforms the reviews read", () =>
    Effect.gen(function* () {
      const forbidden = yield* resolve("/pull/12", { body: PR, reviewsStatus: 403 });
      const malformed = yield* resolve("/pull/12", { body: PR, reviews: { message: "nope" } });
      const truncated = yield* resolve("/pull/12", {
        body: PR,
        headers: {
          link: '<https://api.github.com/repos/acme/repo/pulls/12/reviews?page=2>; rel="next"',
        },
      });

      for (const details of [forbidden, malformed, truncated]) {
        expect(details).toMatchObject({ kind: "pull_request", state: "merged" });
        expect(details).not.toHaveProperty("reviewDecision");
        expect(details).not.toHaveProperty("reviewers");
      }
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
        attempt: 2,
        headCommitMessage: "Fix upload",
        jobs: [{ name: "Test" }],
        actor: "author",
        actorAvatarUrl: "https://avatars.githubusercontent.com/u/3",
      });
      expect(job).toMatchObject({
        kind: "job",
        title: "Test",
        durationMs: 60_000,
        attempt: 2,
        headCommitMessage: "Fix upload",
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

  it.effect("falls back to the triggering actor and leaves absent avatars null", () =>
    Effect.gen(function* () {
      const run = yield* resolve("/actions/runs/123", {
        body: {
          ...RUN,
          actor: null,
          triggering_actor: { login: "rerunner", avatar_url: "https://avatars.example/u/4" },
        },
      });
      const repo = yield* resolve("", { body: { ...REPOSITORY, owner: null } });
      const pr = yield* resolve("/pull/12", { body: { ...PR, user: { login: "author" } } });

      expect(run).toMatchObject({
        actor: "rerunner",
        actorAvatarUrl: "https://avatars.example/u/4",
      });
      expect(repo).toMatchObject({ ownerAvatarUrl: null });
      expect(pr).toMatchObject({ author: "author", authorAvatarUrl: null });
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

const SEARCH_ISSUE_ITEMS = {
  total_count: 3,
  incomplete_results: false,
  items: [
    {
      number: 42,
      title: "Cap the extraction window",
      state: "open",
      state_reason: null,
      html_url: "https://github.com/acme/repo/issues/42",
      user: { login: "author", avatar_url: "https://avatars.githubusercontent.com/u/2" },
      comments: 4,
      updated_at: "2026-09-21T00:00:00Z",
    },
    {
      number: 12,
      title: "Fix upload",
      state: "closed",
      html_url: "https://github.com/acme/repo/pull/12",
      user: { login: "author" },
      updated_at: "2026-09-21T00:00:00Z",
      draft: false,
      pull_request: { merged_at: "2026-09-21T00:00:00Z" },
    },
    {
      number: 7,
      title: "Outside the linked set",
      state: "open",
      html_url: "https://github.com/other/repo/issues/7",
      user: { login: "stranger" },
      updated_at: "2026-09-21T00:00:00Z",
    },
  ],
};

const SEARCH_CODE_ITEMS = {
  total_count: 1,
  incomplete_results: false,
  items: [
    {
      name: "index.ts",
      path: "src/index.ts",
      html_url: `https://github.com/acme/repo/blob/${"a".repeat(40)}/src/index.ts`,
      repository: { full_name: "acme/repo", default_branch: "dev" },
    },
  ],
};

interface SearchOptions extends FixtureOptions {
  readonly filter?: "all" | "repositories" | "issues" | "pull_requests" | "code";
  readonly query?: string;
  readonly repositories?: typeof REPOSITORIES;
}

const searchQuery = (url: string) => decodeURIComponent(url).replaceAll("+", " ");

const search = ({
  filter = "all",
  query = "window",
  repositories,
  ...options
}: SearchOptions = {}) =>
  Effect.gen(function* () {
    const service = yield* GithubReferences;

    return yield* service.search({
      orgId: "org_1",
      memberId: "member_1",
      query,
      filter,
      repositories: repositories ?? REPOSITORIES,
    });
  }).pipe(Effect.provide(GithubReferences.Default.pipe(Layer.provide(fixture(options)))));

describe("GitHub reference search", () => {
  it.effect("scopes issues and pull requests to the linked repositories and splits them", () =>
    Effect.gen(function* () {
      const urls: Array<string> = [];
      const result = yield* search({
        onRequest: (request) => urls.push(request.url),
        searchIssues: SEARCH_ISSUE_ITEMS,
        searchCode: SEARCH_CODE_ITEMS,
      });

      expect(
        urls
          .filter((url) => url.includes("/search/issues"))
          .map(searchQuery)
          .sort(),
      ).toStrictEqual([
        "https://api.github.com/search/issues?q=window repo:acme/repo repo:acme/docs is:issue&per_page=10",
        "https://api.github.com/search/issues?q=window repo:acme/repo repo:acme/docs is:pr&per_page=10",
      ]);
      expect(result.issues).toStrictEqual([
        {
          target: parseGithubReferenceUrl("https://github.com/acme/repo/issues/42"),
          repository: "acme/repo",
          title: "Cap the extraction window",
          state: "open",
          stateReason: null,
          author: "author",
          updatedAt: "2026-09-21T00:00:00Z",
          commentCount: 4,
        },
      ]);
      expect(result.pullRequests).toStrictEqual([
        {
          target: parseGithubReferenceUrl("https://github.com/acme/repo/pull/12"),
          repository: "acme/repo",
          title: "Fix upload",
          state: "merged",
          draft: false,
          author: "author",
          updatedAt: "2026-09-21T00:00:00Z",
        },
      ]);
      expect(result.truncated).toBe(true);
    }),
  );

  it.effect("filters the linked repositories without asking GitHub", () =>
    Effect.gen(function* () {
      const result = yield* search({
        filter: "repositories",
        query: "doc",
        onRequest: (request) => expect.unreachable(`Unexpected request ${request.url}`),
      });

      expect(result.repositories).toStrictEqual([
        {
          target: parseGithubReferenceUrl("https://github.com/acme/docs"),
          repository: "acme/docs",
          title: "docs",
          description: null,
          private: false,
          defaultBranch: "main",
        },
      ]);
      expect(result.issues).toStrictEqual([]);
      expect(result.code).toStrictEqual({ items: [], unavailable: null });
    }),
  );

  it.effect("reads code results on the default branch through the personal connection", () =>
    Effect.gen(function* () {
      const urls: Array<string> = [];
      const result = yield* search({
        filter: "code",
        personalToken: "personal-secret",
        onRequest: (request) => urls.push(request.url),
        searchCode: SEARCH_CODE_ITEMS,
      });

      expect(urls.map(searchQuery)).toStrictEqual([
        "https://api.github.com/search/code?q=window repo:acme/repo repo:acme/docs&per_page=10",
      ]);
      expect(result.code).toStrictEqual({
        items: [
          {
            target: parseGithubReferenceUrl("https://github.com/acme/repo/blob/dev/src/index.ts"),
            repository: "acme/repo",
            title: "index.ts",
            path: "src/index.ts",
            ref: "dev",
            language: "TypeScript",
          },
        ],
        unavailable: null,
      });
    }),
  );

  it.effect("says a personal connection is required when code search is refused", () =>
    Effect.gen(function* () {
      const result = yield* search({ filter: "code", searchStatus: 403 });

      expect(result.code).toStrictEqual({ items: [], unavailable: "personal_connection_required" });
    }),
  );

  it.effect("falls back to the installation account when no repository fits the scope", () =>
    Effect.gen(function* () {
      const urls: Array<string> = [];

      yield* search({
        filter: "issues",
        repositories: [],
        onRequest: (request) => urls.push(request.url),
      });

      expect(urls.map(searchQuery)).toStrictEqual([
        "https://api.github.com/search/issues?q=window org:acme is:issue&per_page=10",
      ]);
    }),
  );

  it.effect("asks GitHub nothing for an empty query or an unscopable workspace", () =>
    Effect.gen(function* () {
      const blank = yield* search({
        query: "",
        onRequest: (request) => expect.unreachable(`Unexpected request ${request.url}`),
      });
      const unscoped = yield* search({
        accountLabel: null,
        repositories: [],
        onRequest: (request) => expect.unreachable(`Unexpected request ${request.url}`),
      });

      expect(blank.repositories).toHaveLength(2);
      expect(blank.issues).toStrictEqual([]);
      expect(unscoped.repositories).toStrictEqual([]);
    }),
  );

  it.effect("maps a secondary rate limit onto the shared cooldown error", () =>
    Effect.gen(function* () {
      const exit = yield* search({
        filter: "issues",
        searchStatus: 403,
        headers: { "retry-after": "120", "x-ratelimit-remaining": "9" },
        searchIssues: { message: "You have exceeded a secondary rate limit" },
      }).pipe(Effect.exit);

      expectFailure(exit, "ExternalReferenceRateLimited");
    }),
  );
});

describe("GitHub issue and file resolution", () => {
  it.effect("reads an issue and bounds its body excerpt", () =>
    Effect.gen(function* () {
      const result = yield* resolve("/issues/42", {
        body: ISSUE,
        onRequest: (request) =>
          expect(request.url).toBe("https://api.github.com/repos/acme/repo/issues/42"),
      });

      expect(result).toStrictEqual({
        provider: "github",
        kind: "issue",
        owner: "acme",
        repo: "repo",
        identifier: "acme/repo#42",
        url: "https://github.com/acme/repo/issues/42",
        title: "Cap the extraction window",
        description: "b".repeat(1000),
        number: 42,
        state: "closed",
        stateReason: "not_planned",
        author: "author",
        authorAvatarUrl: "https://avatars.githubusercontent.com/u/2",
        createdAt: "2026-09-20T00:00:00Z",
        updatedAt: "2026-09-21T00:00:00Z",
        closedAt: "2026-09-21T00:00:00Z",
        commentCount: 4,
        labels: [{ name: "bug", color: "eb5757" }],
        assignees: ["brunostjohn"],
        milestone: "Wave one",
      });
    }),
  );

  it.effect("points a pull request number at the pull request kind", () =>
    Effect.gen(function* () {
      const exit = yield* resolve("/issues/42", {
        body: {
          ...ISSUE,
          pull_request: { url: "https://api.github.com/repos/acme/repo/pulls/42" },
        },
      }).pipe(Effect.exit);

      expectFailure(exit, "ExternalReferenceInvalidTarget");
    }),
  );

  it.effect("refuses an issue that answers for another repository or number", () =>
    Effect.gen(function* () {
      const moved = yield* resolve("/issues/42", {
        body: { ...ISSUE, repository_url: "https://api.github.com/repos/other/repo" },
      }).pipe(Effect.exit);
      const renumbered = yield* resolve("/issues/42", {
        body: { ...ISSUE, number: 43 },
      }).pipe(Effect.exit);

      expectFailure(moved, "ExternalReferenceNotFound");
      expectFailure(renumbered, "ExternalReferenceNotFound");
    }),
  );

  it.effect("reads file metadata without ever storing the contents", () =>
    Effect.gen(function* () {
      const urls: Array<string> = [];
      const result = yield* resolve("/blob/dev/src/index.ts", {
        body: FILE_CONTENT,
        onRequest: (request) => urls.push(request.url),
      });

      expect(urls.map((url) => decodeURIComponent(url))).toStrictEqual([
        "https://api.github.com/repos/acme/repo/contents/src/index.ts?ref=dev",
        "https://api.github.com/repos/acme/repo/commits?path=src/index.ts&sha=dev&per_page=1",
      ]);
      expect(result).toStrictEqual({
        provider: "github",
        kind: "file",
        owner: "acme",
        repo: "repo",
        identifier: "acme/repo:src/index.ts",
        url: "https://github.com/acme/repo/blob/dev/src/index.ts",
        title: "index.ts",
        description: null,
        path: "src/index.ts",
        ref: "dev",
        sha: "c".repeat(40),
        size: 2048,
        language: "TypeScript",
        htmlUrl: "https://github.com/acme/repo/blob/dev/src/index.ts",
        lastCommitAt: "2026-09-19T00:00:00Z",
      });
      expect(JSON.stringify(result)).not.toContain("bmV2ZXIgc3RvcmVk");
    }),
  );

  it.effect("leaves the last commit unknown when the commit list refuses", () =>
    Effect.gen(function* () {
      const result = yield* resolve("/blob/dev/src/index.ts", {
        body: FILE_CONTENT,
        commits: { message: "Not Found" },
      });

      expect(result).toMatchObject({ kind: "file", lastCommitAt: null });
    }),
  );

  it.effect("refuses a blob that does not name the file the reference carries", () =>
    Effect.gen(function* () {
      const directory = yield* resolve("/blob/dev/src/index.ts", {
        body: { ...FILE_CONTENT, type: "dir" },
      }).pipe(Effect.exit);
      const elsewhere = yield* resolve("/blob/dev/src/index.ts", {
        body: { ...FILE_CONTENT, path: "src/other.ts" },
      }).pipe(Effect.exit);

      expectFailure(directory, "ExternalReferenceNotFound");
      expectFailure(elsewhere, "ExternalReferenceNotFound");
    }),
  );
});
