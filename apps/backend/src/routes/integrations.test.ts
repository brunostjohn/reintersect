import type { BeginWorkspaceIntegrationOptions } from "@reintersect/effect/services";
import { Headers, HttpClient, type HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  ExternalReferenceDisconnected,
  ExternalReferenceInvalidTarget,
  ExternalReferenceNotFound,
  ExternalReferenceRateLimited,
  ExternalReferenceUnavailable,
  ExternalReferenceWorkspaceMismatch,
  LinearAccountRequired,
  LinearAccountWorkspaceMismatch,
  parseGithubReferenceUrl,
} from "@reintersect/effect/schema";
import {
  GithubReferences,
  LinearIssues,
  WorkspaceIntegrations,
} from "@reintersect/effect/services";
import { AnalyticsTestLayer, PosthogTest } from "@reintersect/effect/test";
import {
  Cause,
  type Context,
  Deferred,
  Effect,
  Equal,
  Exit,
  Fiber,
  Layer,
  Option,
  TestClock,
} from "effect";
import { CurrentPaid, Paid } from "#middleware/paid/definition";
import { IntegrationsRPCLive } from "#routes/integrations";
import { IntegrationsRPC } from "#rpc";

const paidFor = (role: string) =>
  new Paid({
    paid: true,
    org: { id: "org_1", name: "Reintersect" },
    member: {
      id: "member_1",
      role,
      userId: "user_1",
      organizationId: "org_1",
      createdAt: new Date(0),
    },
    session: { userId: "user_1", activeOrganizationId: "org_1" },
    user: { id: "user_1", email: "owner@example.com" },
  });

const GITHUB_INSTALLATION_REPOSITORIES = [
  {
    id: 11,
    name: "reintersect",
    full_name: "reintersect/reintersect",
    private: true,
    default_branch: "dev",
    clone_url: "https://github.com/reintersect/reintersect.git",
    owner: { login: "reintersect" },
  },
  {
    id: 22,
    name: "docs",
    full_name: "reintersect/docs",
    private: false,
    default_branch: "main",
    clone_url: "https://github.com/reintersect/docs.git",
    owner: { login: "reintersect" },
  },
];

const activeGithubIntegration = {
  id: "integration_1",
  status: "Active",
  githubProviderSpecifics: {
    installationId: "1001",
    accessToken: "ghs_installation_token",
    expiresAt: new Date(0),
  },
  linearProviderSpecifics: null,
};

interface DependencyOptions {
  readonly onBegin: (call: BeginWorkspaceIntegrationOptions) => void;
  readonly integration: unknown;
  readonly onRequest: (url: string) => void;
  readonly resolveGithub?: GithubReferences["resolve"];
}

const dependencies = ({ onBegin, integration, onRequest, resolveGithub }: DependencyOptions) =>
  Layer.mergeAll(
    Layer.succeed(
      GithubReferences,
      GithubReferences.make({
        resolve: resolveGithub ?? (() => Effect.die("Unexpected GitHub lookup")),
      }),
    ),
    Layer.succeed(WorkspaceIntegrations, {
      begin: (call: BeginWorkspaceIntegrationOptions) => {
        onBegin(call);

        return Effect.succeed({ authorizeUrl: "https://github.com/apps/test/installations/new" });
      },
      ensureFreshForOrg: () => Effect.succeed([]),
    } as unknown as Context.Tag.Service<typeof WorkspaceIntegrations>),
    AnalyticsTestLayer,
    Layer.succeed(PrismaService, {
      workspaceIntegration: { findUnique: () => Effect.succeed(integration) },
    } as never),
    Layer.succeed(
      HttpClient.HttpClient,
      HttpClient.make((request: HttpClientRequest.HttpClientRequest) => {
        onRequest(request.url);

        return Effect.succeed(
          HttpClientResponse.fromWeb(
            request,
            new Response(
              JSON.stringify({
                total_count: GITHUB_INSTALLATION_REPOSITORIES.length,
                repositories: GITHUB_INSTALLATION_REPOSITORIES,
              }),
              { headers: { "content-type": "application/json" } },
            ),
          ),
        );
      }),
    ),
  );

const noop = () => {};

const runBegin = (role: string, onBegin: (call: BeginWorkspaceIntegrationOptions) => void) =>
  IntegrationsRPC.accessHandler("BeginWorkspaceIntegration").pipe(
    Effect.flatMap((handler) =>
      (
        handler as unknown as (payload: {
          provider: string;
        }) => Effect.Effect<{ authorizeUrl: string }, { _tag: string }>
      )({ provider: "Github" }),
    ),
    Effect.provide(
      IntegrationsRPCLive.pipe(
        Layer.provide(dependencies({ onBegin, integration: null, onRequest: noop })),
      ),
    ),
    Effect.provideService(CurrentPaid, paidFor(role)),
    Effect.provideService(
      LinearIssues,
      LinearIssues.make({
        resolve: () => Effect.die("Unexpected Linear lookup"),
        search: () => Effect.die("Unexpected Linear search"),
      }),
    ),
  );

interface WorkspaceRepository {
  readonly id: number;
  readonly fullName: string;
  readonly defaultBranch: string;
  readonly private: boolean;
}

const runListRepositories = (role: string, onRequest: (url: string) => void) =>
  IntegrationsRPC.accessHandler("ListWorkspaceGithubRepositories").pipe(
    Effect.flatMap((handler) =>
      (
        handler as unknown as () => Effect.Effect<
          { repositories: ReadonlyArray<WorkspaceRepository> },
          { _tag: string }
        >
      )(),
    ),
    Effect.provide(
      IntegrationsRPCLive.pipe(
        Layer.provide(
          dependencies({ onBegin: noop, integration: activeGithubIntegration, onRequest }),
        ),
      ),
    ),
    Effect.provideService(CurrentPaid, paidFor(role)),
    Effect.provideService(
      LinearIssues,
      LinearIssues.make({
        resolve: () => Effect.die("Unexpected Linear lookup"),
        search: () => Effect.die("Unexpected Linear search"),
      }),
    ),
  );

describe("integrations.beginWorkspaceIntegration", () => {
  it.effect("lets an owner begin a workspace integration for their org", () =>
    Effect.gen(function* () {
      const calls: BeginWorkspaceIntegrationOptions[] = [];

      const result = yield* runBegin("owner", (call) => calls.push(call));

      expect(result.authorizeUrl).toContain("installations/new");
      expect(calls).toStrictEqual([
        { orgId: "org_1", memberId: "member_1", provider: "Github", returnTo: null },
      ]);
    }),
  );

  it.effect("lets an admin begin a workspace integration", () =>
    Effect.gen(function* () {
      const calls: BeginWorkspaceIntegrationOptions[] = [];

      yield* runBegin("admin", (call) => calls.push(call));

      expect(calls).toHaveLength(1);
    }),
  );

  it.effect("refuses a plain member before touching the provider", () =>
    Effect.gen(function* () {
      const calls: BeginWorkspaceIntegrationOptions[] = [];

      const error = yield* runBegin("member", (call) => calls.push(call)).pipe(Effect.flip);

      expect(error._tag).toBe("UnauthorizedError");
      expect(calls).toHaveLength(0);
    }),
  );
});

describe("integrations.listWorkspaceGithubRepositories", () => {
  it.effect("returns the installation repositories for an owner", () =>
    Effect.gen(function* () {
      const urls: string[] = [];

      const result = yield* runListRepositories("owner", (url) => urls.push(url));

      expect(result.repositories).toStrictEqual([
        { id: 11, fullName: "reintersect/reintersect", defaultBranch: "dev", private: true },
        { id: 22, fullName: "reintersect/docs", defaultBranch: "main", private: false },
      ]);
      expect(urls).toHaveLength(1);
      expect(urls[0]).toContain("/installation/repositories");
    }),
  );

  it.effect("refuses a plain member before calling GitHub", () =>
    Effect.gen(function* () {
      const urls: string[] = [];

      const error = yield* runListRepositories("member", (url) => urls.push(url)).pipe(Effect.flip);

      expect(error._tag).toBe("UnauthorizedError");
      expect(urls).toHaveLength(0);
    }),
  );
});

describe("integrations.resolveExternalReference", () => {
  it.effect("searches only the authenticated workspace for a paid member", () =>
    Effect.gen(function* () {
      const handler = yield* IntegrationsRPC.accessHandler("SearchLinearIssues");
      const result = yield* handler(
        { query: "demo", filter: "assigned", cursor: "native-cursor" },
        Headers.empty,
      );

      expect(result.issues).toEqual([]);
    }).pipe(
      Effect.provide(
        IntegrationsRPCLive.pipe(
          Layer.provide(dependencies({ onBegin: noop, integration: null, onRequest: noop })),
        ),
      ),
      Effect.provideService(CurrentPaid, paidFor("member")),
      Effect.provideService(
        LinearIssues,
        LinearIssues.make({
          resolve: () => Effect.die("Unexpected Linear lookup"),
          search: ({ orgId, query, filter, memberId, cursor }) => {
            expect(orgId).toBe("org_1");
            expect(query).toBe("demo");
            expect(filter).toBe("assigned");
            expect(memberId).toBe(paidFor("member").member.id);
            expect(cursor).toBe("native-cursor");

            return Effect.succeed({ issues: [], nextCursor: null });
          },
        }),
      ),
    ),
  );
  it.effect("lets a paid member resolve using only the authenticated workspace", () =>
    Effect.gen(function* () {
      const handler = yield* IntegrationsRPC.accessHandler("ResolveExternalReference");
      const result = yield* handler(
        { target: { provider: "linear", identifier: "REI-123" } },
        Headers.empty,
      );

      expect(result.identifier).toBe("REI-123");
    }).pipe(
      Effect.provide(
        IntegrationsRPCLive.pipe(
          Layer.provide(dependencies({ onBegin: noop, integration: null, onRequest: noop })),
        ),
      ),
      Effect.provideService(CurrentPaid, paidFor("member")),
      Effect.provideService(
        LinearIssues,
        LinearIssues.make({
          search: () => Effect.die("Unexpected Linear search"),
          resolve: ({ orgId, target }) => {
            expect(orgId).toBe("org_1");
            expect(target).toEqual({ provider: "linear", identifier: "REI-123" });

            return Effect.succeed({
              provider: "linear",
              identifier: "REI-123",
              url: "https://linear.app/acme/issue/REI-123",
              title: "Demo",
              description: null,
              status: null,
              assignee: null,
              priority: null,
              project: null,
              statusType: null,
              statusColor: null,
              priorityValue: null,
              teamName: null,
              updatedAt: null,
            });
          },
        }),
      ),
    ),
  );
});

const LINEAR_ISSUE = {
  provider: "linear" as const,
  identifier: "REI-123",
  url: "https://linear.app/acme/issue/REI-123",
  title: "Confidential issue title",
  description: "Confidential issue description",
  status: null,
  assignee: "Sensitive assignee",
  priority: null,
  project: "Confidential project",
  statusType: null,
  statusColor: null,
  priorityValue: null,
  teamName: null,
  updatedAt: null,
};

const resolveReference = IntegrationsRPC.accessHandler("ResolveExternalReference").pipe(
  Effect.flatMap((handler) => handler({ target: LINEAR_ISSUE }, Headers.empty)),
);

const searchReferences = IntegrationsRPC.accessHandler("SearchLinearIssues").pipe(
  Effect.flatMap((handler) =>
    handler({ query: "Confidential search text", filter: "assigned" }, Headers.empty),
  ),
);

const linearAnalyticsLayer = IntegrationsRPCLive.pipe(
  Layer.provideMerge(dependencies({ onBegin: noop, integration: null, onRequest: noop })),
);

describe("external reference request analytics", () => {
  it.effect("records one successful search with safe counts, identity, filter, and latency", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      const result = yield* searchReferences;
      const events = yield* posthog.getCapturedEvents;

      expect(result.issues).toEqual([LINEAR_ISSUE]);
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({
        event: "external_reference_request_completed",
        distinctId: "user_1",
        groups: { organization: "org_1" },
        properties: {
          user_id: "user_1",
          member_id: "member_1",
          workspace_id: "org_1",
          provider: "linear",
          operation: "search",
          outcome: "success",
          failure_category: "none",
          search_filter: "assigned",
          result_count: 1,
          duration_ms: 125,
        },
      });
      expect(Object.keys(events[0]?.properties ?? {}).sort()).toEqual(
        [
          "app_version",
          "environment",
          "member_id",
          "surface",
          "user_id",
          "workspace_id",
          "product",
          "provider",
          "operation",
          "outcome",
          "failure_category",
          "search_filter",
          "result_count",
          "duration_ms",
        ].sort(),
      );
      expect(JSON.stringify(events)).not.toMatch(/Confidential|Sensitive|REI-123|linear\.app/);
    }).pipe(
      Effect.provide(linearAnalyticsLayer),
      Effect.provideService(CurrentPaid, paidFor("member")),
      Effect.provideService(
        LinearIssues,
        LinearIssues.make({
          resolve: () => Effect.die("Unexpected lookup"),
          search: () =>
            TestClock.adjust(125).pipe(Effect.as({ issues: [LINEAR_ISSUE], nextCursor: null })),
        }),
      ),
    ),
  );

  it.effect("records successful resolve without search properties", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      const result = yield* resolveReference;
      const events = yield* posthog.getCapturedEvents;

      expect(result).toEqual(LINEAR_ISSUE);
      expect(events).toHaveLength(1);
      expect(events[0]?.properties).toMatchObject({
        operation: "resolve",
        outcome: "success",
        result_count: 1,
        failure_category: "none",
      });
      expect(events[0]?.properties).not.toHaveProperty("search_filter");
      expect(JSON.stringify(events)).not.toMatch(/Confidential|Sensitive|REI-123|linear\.app/);
    }).pipe(
      Effect.provide(linearAnalyticsLayer),
      Effect.provideService(CurrentPaid, paidFor("member")),
      Effect.provideService(
        LinearIssues,
        LinearIssues.make({
          resolve: () => Effect.succeed(LINEAR_ISSUE),
          search: () => Effect.die("Unexpected search"),
        }),
      ),
    ),
  );

  const message = "Sensitive remote error with credentials and issue title";

  for (const [error, category] of [
    [new ExternalReferenceDisconnected({ message }), "disconnected"],
    [new ExternalReferenceNotFound({ message }), "not_found"],
    [new ExternalReferenceWorkspaceMismatch({ message }), "workspace_mismatch"],
    [new ExternalReferenceUnavailable({ message }), "unavailable"],
    [new ExternalReferenceInvalidTarget({ message }), "invalid_target"],
    [new LinearAccountRequired({ message }), "account_required"],
    [new LinearAccountWorkspaceMismatch({ message }), "account_workspace_mismatch"],
    [new ExternalReferenceRateLimited({ message, retryAt: 60_000 }), "rate_limited"],
  ] as const) {
    it.effect(
      `classifies ${category} once without changing the failure or leaking its message`,
      () =>
        Effect.gen(function* () {
          const posthog = yield* PosthogTest;
          const exit = yield* searchReferences.pipe(Effect.exit);
          const events = yield* posthog.getCapturedEvents;

          expect(Equal.equals(exit, Exit.fail(error))).toBe(true);
          expect(events).toHaveLength(1);
          expect(events[0]?.properties).toMatchObject({
            operation: "search",
            outcome: "failure",
            failure_category: category,
            result_count: 0,
          });
          expect(JSON.stringify(events)).not.toMatch(/Sensitive|credentials|Confidential|retryAt/);
        }).pipe(
          Effect.provide(linearAnalyticsLayer),
          Effect.provideService(CurrentPaid, paidFor("member")),
          Effect.provideService(
            LinearIssues,
            LinearIssues.make({
              resolve: () => Effect.die("Unexpected lookup"),
              search: () => Effect.fail(error),
            }),
          ),
        ),
    );
  }

  it.effect("preserves successful reads when analytics delivery fails", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* posthog.failCaptures;
      expect(yield* resolveReference).toEqual(LINEAR_ISSUE);
      expect(yield* posthog.getCaptureAttempts).toHaveLength(1);
      expect(yield* posthog.getCapturedEvents).toEqual([]);
    }).pipe(
      Effect.provide(linearAnalyticsLayer),
      Effect.provideService(CurrentPaid, paidFor("member")),
      Effect.provideService(
        LinearIssues,
        LinearIssues.make({
          resolve: () => Effect.succeed(LINEAR_ISSUE),
          search: () => Effect.die("Unexpected search"),
        }),
      ),
    ),
  );

  it.effect("preserves request failures when analytics delivery also fails", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* posthog.failCaptures;
      const exit = yield* resolveReference.pipe(Effect.exit);

      expect(Equal.equals(exit, Exit.fail(new ExternalReferenceUnavailable({ message })))).toBe(
        true,
      );
      expect(yield* posthog.getCaptureAttempts).toHaveLength(1);
      expect(yield* posthog.getCapturedEvents).toEqual([]);
    }).pipe(
      Effect.provide(linearAnalyticsLayer),
      Effect.provideService(CurrentPaid, paidFor("member")),
      Effect.provideService(
        LinearIssues,
        LinearIssues.make({
          resolve: () => Effect.fail(new ExternalReferenceUnavailable({ message })),
          search: () => Effect.die("Unexpected search"),
        }),
      ),
    ),
  );

  it.effect("records cancellation once without turning it into a request error", () =>
    Effect.gen(function* () {
      const started = yield* Deferred.make<void>();

      return yield* Effect.gen(function* () {
        const posthog = yield* PosthogTest;
        const fiber = yield* Effect.fork(resolveReference);

        yield* Deferred.await(started);
        const exit = yield* Fiber.interrupt(fiber);
        const events = yield* posthog.getCapturedEvents;

        expect(Exit.isInterrupted(exit)).toBe(true);
        expect(events).toHaveLength(1);
        expect(events[0]?.properties).toMatchObject({
          operation: "resolve",
          outcome: "failure",
          failure_category: "interrupted",
          result_count: 0,
        });
      }).pipe(
        Effect.provide(linearAnalyticsLayer),
        Effect.provideService(CurrentPaid, paidFor("member")),
        Effect.provideService(
          LinearIssues,
          LinearIssues.make({
            resolve: () => Deferred.succeed(started, undefined).pipe(Effect.andThen(Effect.never)),
            search: () => Effect.die("Unexpected search"),
          }),
        ),
      );
    }),
  );

  const defect = new Error("Sensitive internal error");

  it.effect("preserves defects without recording raw exception text", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      const exit = yield* resolveReference.pipe(Effect.exit);
      const events = yield* posthog.getCapturedEvents;

      expect(Exit.isFailure(exit)).toBe(true);
      if (Exit.isFailure(exit)) {
        expect(Cause.failureOption(exit.cause)).toEqual(Option.none());
        expect(Option.getOrUndefined(Cause.dieOption(exit.cause))).toMatchObject({
          name: "Error",
          message: defect.message,
        });
      }
      expect(events).toHaveLength(1);
      expect(events[0]?.properties).toMatchObject({
        operation: "resolve",
        outcome: "failure",
        failure_category: "unexpected",
        result_count: 0,
      });
      expect(JSON.stringify(events)).not.toContain("Sensitive");
    }).pipe(
      Effect.provide(linearAnalyticsLayer),
      Effect.provideService(CurrentPaid, paidFor("member")),
      Effect.provideService(
        LinearIssues,
        LinearIssues.make({
          resolve: () => Effect.die(defect),
          search: () => Effect.die("Unexpected search"),
        }),
      ),
    ),
  );
});

const GITHUB_WORKFLOW = {
  provider: "github" as const,
  kind: "workflow" as const,
  owner: "acme",
  repo: "repo",
  identifier: "acme/repo/actions/workflows/ci.yml",
  url: "https://github.com/acme/repo/actions/workflows/ci.yml",
  title: "Confidential CI",
  description: null,
  state: "active",
  path: ".github/workflows/ci.yml",
};

const githubAnalyticsLayer = (resolveGithub: GithubReferences["resolve"]) =>
  IntegrationsRPCLive.pipe(
    Layer.provideMerge(
      Layer.mergeAll(
        dependencies({ onBegin: noop, integration: null, onRequest: noop, resolveGithub }),
        Layer.succeed(
          LinearIssues,
          LinearIssues.make({
            resolve: () => Effect.die("Unexpected Linear lookup"),
            search: () => Effect.die("Unexpected Linear search"),
          }),
        ),
      ),
    ),
  );

const resolveGithubReference = IntegrationsRPC.accessHandler("ResolveExternalReference").pipe(
  Effect.flatMap((handler) => {
    const target = parseGithubReferenceUrl(GITHUB_WORKFLOW.url);

    if (!target) return Effect.die("Invalid fixture URL");
    return handler({ target }, Headers.empty);
  }),
);

describe("GitHub reference RPC", () => {
  it.effect("dispatches to GitHub for a regular member and records safe provider analytics", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      const result = yield* resolveGithubReference;
      const events = yield* posthog.getCapturedEvents;

      expect(result).toEqual(GITHUB_WORKFLOW);
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({
        event: "external_reference_request_completed",
        properties: {
          provider: "github",
          operation: "resolve",
          outcome: "success",
          result_count: 1,
        },
      });
      expect(JSON.stringify(events)).not.toMatch(/Confidential|acme|github.com|ci.yml/);
    }).pipe(
      Effect.provide(
        githubAnalyticsLayer(({ orgId, target }) => {
          expect(orgId).toBe("org_1");
          expect(target.provider).toBe("github");
          return Effect.succeed(GITHUB_WORKFLOW);
        }),
      ),
      Effect.provideService(CurrentPaid, paidFor("member")),
    ),
  );

  it.effect("reports GitHub terminal failures without leaking provider details", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      const failure = yield* resolveGithubReference.pipe(Effect.flip);
      const events = yield* posthog.getCapturedEvents;

      expect(failure._tag).toBe("ExternalReferenceNotFound");
      expect(events).toHaveLength(1);
      expect(events[0]?.properties).toMatchObject({
        provider: "github",
        outcome: "failure",
        failure_category: "not_found",
        result_count: 0,
      });
      expect(JSON.stringify(events)).not.toContain("Confidential");
    }).pipe(
      Effect.provide(
        githubAnalyticsLayer(() =>
          Effect.fail(new ExternalReferenceNotFound({ message: "Confidential provider detail" })),
        ),
      ),
      Effect.provideService(CurrentPaid, paidFor("member")),
    ),
  );

  it.effect("keeps successful resolution independent of analytics delivery", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* posthog.failCaptures;
      expect(yield* resolveGithubReference).toEqual(GITHUB_WORKFLOW);
    }).pipe(
      Effect.provide(githubAnalyticsLayer(() => Effect.succeed(GITHUB_WORKFLOW))),
      Effect.provideService(CurrentPaid, paidFor("member")),
    ),
  );
});
