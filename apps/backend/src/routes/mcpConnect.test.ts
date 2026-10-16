import type { BeginMcpConnectOptions } from "@reintersect/effect/services";
import { HttpLayerRouter, HttpServer, KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobs } from "@reintersect/background-jobs";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "@reintersect/background-jobs/test";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import {
  AnalyticsService,
  Drizzle,
  McpConnect,
  McpOAuthExchangeError,
  McpOAuthStateInvalidError,
  PosthogService,
  RedisClientService,
} from "@reintersect/effect/services";
import { AnalyticsTestLayer, PosthogTest } from "@reintersect/effect/test";
import { appUrl } from "@reintersect/effect/utils";
import { Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { putOneTime } from "#connect/oneTimeStore";
import { mcpAppConnectFlows, mcpAppConnectStarts } from "#mcpConnectors/appConnect";
import { McpConnectRoutes } from "#routes/mcpConnect";
import { BetterAuth, ProductUsage } from "#services/index";

vi.mock("#middleware/index", async () => {
  const definition = await import("#middleware/org/definition");
  const seedIds = await import("@reintersect/database/seedIds");
  const { Effect: TestEffect, Layer: TestLayer } = await import("effect");

  const orgAndMember = new definition.OrgAndMember({
    org: { id: seedIds.REINTERSECT_ORG_ID, name: "Reintersect" },
    member: {
      id: seedIds.BRUNO_MEMBER_ID,
      role: "owner",
      userId: seedIds.BRUNO_USER_ID,
      organizationId: seedIds.REINTERSECT_ORG_ID,
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
    },
    session: { userId: seedIds.BRUNO_USER_ID, activeOrganizationId: seedIds.REINTERSECT_ORG_ID },
    user: { id: seedIds.BRUNO_USER_ID, email: "bruno@example.com" },
  });

  return {
    CurrentOrgAndMember: definition.CurrentOrgAndMember,
    OrgMiddlewareLive: TestLayer.succeed(
      definition.OrgMiddleware,
      TestEffect.succeed(orgAndMember),
    ),
  };
});

const flagState = vi.hoisted(() => ({ enabled: true }));

vi.mock("#apps/registry/flag", () => ({
  integrationsEnabled: () => Effect.succeed(flagState.enabled),
}));

vi.mock("#services/index", async () => {
  const { Context: MockContext } = await import("effect");

  return {
    BetterAuth: MockContext.GenericTag("@reintersect/backend/services/betterAuth/BetterAuth"),
    ProductUsage: MockContext.GenericTag("@reintersect/backend/services/ProductUsage"),
  };
});

const AUTHORIZATION_URL = "https://auth.example.com/authorize?state=fixture";

const RETURN_TO = "/settings/workspace/integrations/mcp/connector_1";

const connectRequest = (fetchSite?: string) =>
  new Request(
    `https://api.reintersect.com/integrations/mcp/connect?connectorId=connector_1&returnTo=${encodeURIComponent(RETURN_TO)}`,
    { headers: fetchSite === undefined ? {} : { "sec-fetch-site": fetchSite } },
  );

const MockedOrgMiddlewareServices = Layer.mergeAll(
  Layer.succeed(BetterAuth, {} as never),
  Layer.succeed(ProductUsage, { recordFromHeaders: () => Effect.void } as never),
  Layer.succeed(Drizzle, {} as never),
  KeyValueStore.layerMemory,
);

const begunWith = (begun: Array<BeginMcpConnectOptions>) =>
  Layer.mergeAll(
    Layer.succeed(McpConnect, {
      begin: (options: BeginMcpConnectOptions) =>
        Effect.sync(() => {
          begun.push(options);

          return { _tag: "Authorize", authorizationUrl: AUTHORIZATION_URL, state: "state" };
        }),
    } as unknown as McpConnect),
    Layer.succeed(PrismaService, {} as PrismaService),
    Layer.succeed(RedisClientService, {} as never),
    BackgroundJobsTestLayer,
    AnalyticsTestLayer,
    MockedOrgMiddlewareServices,
    HttpServer.layerContext,
  );

describe("GET /integrations/mcp/connect", () => {
  it.effect("starts a connection only when the dashboard or the member started it", () => {
    const begun: Array<BeginMcpConnectOptions> = [];
    const routes = McpConnectRoutes.pipe(Layer.provide(begunWith(begun)));

    return Effect.acquireUseRelease(
      Effect.sync(() => HttpLayerRouter.toWebHandler(routes, { disableLogger: true })),
      ({ handler }) =>
        Effect.gen(function* () {
          const crossSite = yield* Effect.promise(() => handler(connectRequest("cross-site")));

          expect(crossSite.status).toBe(302);
          expect(crossSite.headers.get("location")).toBe(new URL(RETURN_TO, appUrl).href);
          expect(begun).toHaveLength(0);

          const sameSite = yield* Effect.promise(() => handler(connectRequest("same-site")));
          const typed = yield* Effect.promise(() => handler(connectRequest("none")));
          const legacy = yield* Effect.promise(() => handler(connectRequest()));

          expect([sameSite, typed, legacy].map(({ headers }) => headers.get("location"))).toEqual([
            AUTHORIZATION_URL,
            AUTHORIZATION_URL,
            AUTHORIZATION_URL,
          ]);
          expect(begun.map(({ connectorId, returnTo }) => ({ connectorId, returnTo }))).toEqual([
            { connectorId: "connector_1", returnTo: RETURN_TO },
            { connectorId: "connector_1", returnTo: RETURN_TO },
            { connectorId: "connector_1", returnTo: RETURN_TO },
          ]);
        }),
      ({ dispose }) => Effect.promise(dispose),
    );
  });

  it.effect("sends members back without connecting while integrations are off", () => {
    const begun: Array<BeginMcpConnectOptions> = [];
    const routes = McpConnectRoutes.pipe(Layer.provide(begunWith(begun)));

    return Effect.acquireUseRelease(
      Effect.sync(() => HttpLayerRouter.toWebHandler(routes, { disableLogger: true })),
      ({ handler }) =>
        Effect.gen(function* () {
          flagState.enabled = false;

          const refused = yield* Effect.promise(() => handler(connectRequest()));
          const callback = yield* Effect.promise(() => handler(callbackRequest(PENDING_STATE)));

          flagState.enabled = true;

          expect(refused.headers.get("location")).toBe(new URL(RETURN_TO, appUrl).href);
          expect(callback.headers.get("location")).toBe(
            new URL("/settings/agents/connectors", appUrl).href,
          );
          expect(begun).toEqual([]);
        }),
      ({ dispose }) => Effect.promise(dispose),
    );
  });

  it.effect("lands a signed connector as connected and resumes the waiting turn", () =>
    Effect.gen(function* () {
      const backgroundJobs = yield* BackgroundJobs;
      const jobs = yield* BackgroundJobsTest;

      const routes = McpConnectRoutes.pipe(
        Layer.provide(
          Layer.mergeAll(
            Layer.succeed(McpConnect, {
              begin: () => Effect.succeed({ _tag: "Ready" }),
            } as unknown as McpConnect),
            Layer.succeed(PrismaService, {} as PrismaService),
            Layer.succeed(RedisClientService, {} as never),
            Layer.succeed(BackgroundJobs, backgroundJobs),
            AnalyticsTestLayer,
            MockedOrgMiddlewareServices,
            HttpServer.layerContext,
          ),
        ),
      );

      const landed = yield* Effect.acquireUseRelease(
        Effect.sync(() => HttpLayerRouter.toWebHandler(routes, { disableLogger: true })),
        ({ handler }) =>
          Effect.promise(() =>
            handler(
              new Request(
                `https://api.reintersect.com/integrations/mcp/connect?connectorId=connector_1&conversationId=conversation_1&toolCallId=call_1&returnTo=${encodeURIComponent(RETURN_TO)}`,
              ),
            ),
          ),
        ({ dispose }) => Effect.promise(dispose),
      );
      const location = new URL(landed.headers.get("location") ?? "");
      const scheduled = yield* jobs.getScheduledJobs;

      expect(location.pathname).toBe(RETURN_TO);
      expect(Object.fromEntries(location.searchParams)).toEqual({
        mcpConnect: "connected",
        connector: "connector_1",
      });
      expect(scheduled.map(({ jobId, payload }) => ({ jobId, payload }))).toEqual([
        {
          jobId: "resume-mcp-connection",
          payload: {
            memberId: BRUNO_MEMBER_ID,
            connectorId: "connector_1",
            conversationId: "conversation_1",
            toolCallId: "call_1",
            outcome: "connected",
          },
        },
      ]);
    }).pipe(Effect.provide(BackgroundJobsTestLayer)),
  );
});

const PENDING_STATE = "s".repeat(43);

const pendingConnect = {
  authorizationServerUrl: "https://auth.example.com",
  authorizationServer: {
    issuer: "https://auth.example.com",
    authorization_endpoint: "https://auth.example.com/authorize",
    token_endpoint: "https://auth.example.com/token",
    response_types_supported: ["code"],
  },
  resource: "https://mcp.example.com/mcp",
  client: { mode: "Dcr", clientId: "client_1" },
  memberId: BRUNO_MEMBER_ID,
  userId: BRUNO_USER_ID,
  organizationId: REINTERSECT_ORG_ID,
  connectorId: "connector_1",
  connectorKind: "custom",
  codeVerifier: "verifier",
  reconnect: false,
  scopeWidened: false,
};

const pendingTurn = { ...pendingConnect, conversationId: "conversation_1", toolCallId: "call_1" };

const callbackRequest = (state: string) =>
  new Request(`https://api.reintersect.com/integrations/mcp/callback?state=${state}&code=code_1`);

const completingWith = (
  failure: McpOAuthExchangeError | McpOAuthStateInvalidError,
  pending: object = pendingConnect,
) =>
  Effect.gen(function* () {
    const analytics = yield* AnalyticsService;
    const posthog = yield* PosthogService;
    const backgroundJobs = yield* BackgroundJobs;

    return Layer.mergeAll(
      Layer.succeed(McpConnect, {
        complete: () => Effect.fail(failure),
      } as unknown as McpConnect),
      Layer.succeed(RedisClientService, {
        get: (key: string) =>
          Effect.succeed(key.includes(PENDING_STATE) ? JSON.stringify(pending) : null),
      } as unknown as RedisClientService),
      Layer.succeed(AnalyticsService, analytics),
      Layer.succeed(PosthogService, posthog),
      Layer.succeed(BackgroundJobs, backgroundJobs),
      Layer.succeed(PrismaService, {} as PrismaService),
      MockedOrgMiddlewareServices,
      HttpServer.layerContext,
    );
  });

const resumedTurns = Effect.flatMap(BackgroundJobsTest, (jobs) => jobs.getScheduledJobs).pipe(
  Effect.map((scheduled) =>
    scheduled
      .filter(({ jobId }) => jobId === "resume-mcp-connection")
      .map(({ payload }) => payload),
  ),
);

const handleCallback = (dependencies: Effect.Effect.Success<ReturnType<typeof completingWith>>) =>
  Effect.acquireUseRelease(
    Effect.sync(() =>
      HttpLayerRouter.toWebHandler(McpConnectRoutes.pipe(Layer.provide(dependencies)), {
        disableLogger: true,
      }),
    ),
    ({ handler }) => Effect.promise(() => handler(callbackRequest(PENDING_STATE))),
    ({ dispose }) => Effect.promise(dispose),
  );

const failedConnections = Effect.map(PosthogTest, (posthog) => posthog.getCapturedEvents).pipe(
  Effect.flatten,
  Effect.map((events) => events.filter(({ event }) => event === "mcp_connection_failed")),
);

describe("GET /integrations/mcp/callback", () => {
  it.effect("records one failed connection for the member who started it", () =>
    Effect.gen(function* () {
      const dependencies = yield* completingWith(
        new McpOAuthExchangeError({ reason: "Unreachable" }),
      );
      const routes = McpConnectRoutes.pipe(Layer.provide(dependencies));

      yield* Effect.acquireUseRelease(
        Effect.sync(() => HttpLayerRouter.toWebHandler(routes, { disableLogger: true })),
        ({ handler }) =>
          Effect.gen(function* () {
            const failed = yield* Effect.promise(() => handler(callbackRequest(PENDING_STATE)));
            const unknown = yield* Effect.promise(() => handler(callbackRequest("u".repeat(43))));

            expect(failed.status).toBe(302);
            expect(unknown.status).toBe(302);
          }),
        ({ dispose }) => Effect.promise(dispose),
      );

      const events = yield* failedConnections;

      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({
        distinctId: BRUNO_USER_ID,
        properties: {
          connector_id: "connector_1",
          connector_kind: "custom",
          registration_mode: "dcr",
          reason: "unreachable",
          reconnect: false,
          from_agent: false,
        },
      });
      expect(JSON.stringify(events)).not.toContain("auth.example.com");
    }).pipe(Effect.provide(Layer.merge(AnalyticsTestLayer, BackgroundJobsTestLayer))),
  );

  it.effect("leaves a lost state race to the request that took the pending connection", () =>
    Effect.gen(function* () {
      const lost = yield* completingWith(new McpOAuthStateInvalidError(), pendingTurn);

      yield* handleCallback(lost);

      expect(yield* failedConnections).toEqual([]);
      expect(yield* resumedTurns).toEqual([]);

      const failed = yield* completingWith(
        new McpOAuthExchangeError({ reason: "Unreachable" }),
        pendingTurn,
      );

      yield* handleCallback(failed);

      expect(yield* resumedTurns).toEqual([
        {
          memberId: BRUNO_MEMBER_ID,
          connectorId: "connector_1",
          conversationId: "conversation_1",
          toolCallId: "call_1",
          outcome: "failed",
          reason: "exchange-failed",
        },
      ]);
    }).pipe(Effect.provide(Layer.merge(AnalyticsTestLayer, BackgroundJobsTestLayer))),
  );
});

const APP_USER_ID = "user_app";

const APP_MEMBER_ID = "member_app";

const APP_START = {
  userId: APP_USER_ID,
  memberId: APP_MEMBER_ID,
  organizationId: REINTERSECT_ORG_ID,
  connectorId: "connector_1",
  scope: "write",
};

const memoryRedis = () => {
  const store = new Map<string, string>();

  return Layer.succeed(RedisClientService, {
    set: (key: string, value: string | object) =>
      Effect.sync(() => {
        store.set(key, typeof value === "string" ? value : JSON.stringify(value));
      }),
    get: (key: string) => Effect.sync(() => store.get(key) ?? null),
    delete: (key: string) => Effect.sync(() => (store.delete(key) ? 1 : 0)),
  } as unknown as RedisClientService);
};

const appMember = Layer.succeed(PrismaService, {
  member: {
    findFirst: () => Effect.succeed({ user: { id: APP_USER_ID, email: "app@example.com" } }),
  },
  mcpConnector: { findUnique: () => Effect.succeed({ toolSnapshotAt: new Date() }) },
} as unknown as PrismaService);

const appStartRequest = (token: string, fetchSite = "none") =>
  new Request(`https://api.reintersect.com/integrations/mcp/connect/start?token=${token}`, {
    headers: { "sec-fetch-site": fetchSite },
  });

const mobileLanding = (response: Response) => {
  const location = new URL(response.headers.get("location") ?? "");

  return {
    landing: `${location.protocol}//${location.host}${location.pathname}`,
    search: Object.fromEntries(location.searchParams),
  };
};

describe("GET /integrations/mcp/connect/start", () => {
  it.effect("starts an app connection once per link and binds the browser to it", () => {
    const begun: Array<BeginMcpConnectOptions> = [];
    const redis = memoryRedis();

    return Effect.gen(function* () {
      const fresh = yield* putOneTime({ store: mcpAppConnectStarts, value: APP_START });
      const crossSite = yield* putOneTime({ store: mcpAppConnectStarts, value: APP_START });
      const routes = McpConnectRoutes.pipe(
        Layer.provide(
          Layer.mergeAll(
            Layer.succeed(McpConnect, {
              begin: (options: BeginMcpConnectOptions) =>
                Effect.sync(() => {
                  begun.push(options);

                  return {
                    _tag: "Authorize",
                    authorizationUrl: AUTHORIZATION_URL,
                    state: PENDING_STATE,
                  };
                }),
            } as unknown as McpConnect),
            appMember,
            redis,
            BackgroundJobsTestLayer,
            AnalyticsTestLayer,
            MockedOrgMiddlewareServices,
            HttpServer.layerContext,
          ),
        ),
      );

      yield* Effect.acquireUseRelease(
        Effect.sync(() => HttpLayerRouter.toWebHandler(routes, { disableLogger: true })),
        ({ handler }) =>
          Effect.gen(function* () {
            const refused = yield* Effect.promise(() =>
              handler(appStartRequest(crossSite, "cross-site")),
            );
            const started = yield* Effect.promise(() => handler(appStartRequest(fresh)));
            const replayed = yield* Effect.promise(() => handler(appStartRequest(fresh)));

            const cookie = started.headers.get("set-cookie") ?? "";

            expect(started.status).toBe(302);
            expect(started.headers.get("location")).toBe(AUTHORIZATION_URL);
            expect(cookie).toMatch(/^reintersect_mcp_connect=[A-Za-z0-9_-]{43};/u);
            expect(cookie).toContain("HttpOnly");
            expect(cookie).toContain("Path=/integrations/mcp");
            expect(mobileLanding(replayed)).toEqual({
              landing: "com.reintersect.mobile:///settings/agents/connectors",
              search: { mcpConnect: "failed", reason: "state-invalid" },
            });
            expect(mobileLanding(refused).search).toEqual({
              mcpConnect: "failed",
              reason: "session-mismatch",
            });
            expect(begun).toEqual([
              expect.objectContaining({
                connectorId: "connector_1",
                memberId: APP_MEMBER_ID,
                userId: APP_USER_ID,
                organizationId: REINTERSECT_ORG_ID,
                scope: "write",
              }),
            ]);
          }),
        ({ dispose }) => Effect.promise(dispose),
      );
    }).pipe(Effect.provide(redis));
  });
});

describe("GET /integrations/mcp/callback from the app", () => {
  it.effect("completes for the member the browser was bound to and lands back in the app", () => {
    const completedFor: Array<string> = [];
    const redis = memoryRedis();

    return Effect.gen(function* () {
      const binding = yield* putOneTime({
        store: mcpAppConnectFlows,
        value: { ...APP_START, state: PENDING_STATE },
      });
      const stale = yield* putOneTime({
        store: mcpAppConnectFlows,
        value: { ...APP_START, state: "o".repeat(43) },
      });
      const routes = McpConnectRoutes.pipe(
        Layer.provide(
          Layer.mergeAll(
            Layer.succeed(McpConnect, {
              complete: ({ userId }: { readonly userId: string }) =>
                Effect.sync(() => {
                  completedFor.push(userId);

                  return {
                    connectionId: "connection_1",
                    connectorId: "connector_1",
                    memberId: APP_MEMBER_ID,
                    conversationId: Option.none(),
                    toolCallId: Option.none(),
                    returnTo: Option.none(),
                  };
                }),
            } as unknown as McpConnect),
            appMember,
            redis,
            BackgroundJobsTestLayer,
            AnalyticsTestLayer,
            MockedOrgMiddlewareServices,
            HttpServer.layerContext,
          ),
        ),
      );
      const callbackWith = (cookie: string) =>
        new Request(
          `https://api.reintersect.com/integrations/mcp/callback?state=${PENDING_STATE}&code=code_1`,
          { headers: { cookie } },
        );

      yield* Effect.acquireUseRelease(
        Effect.sync(() => HttpLayerRouter.toWebHandler(routes, { disableLogger: true })),
        ({ handler }) =>
          Effect.gen(function* () {
            const app = yield* Effect.promise(() =>
              handler(callbackWith(`reintersect_mcp_connect=${binding}`)),
            );
            const web = yield* Effect.promise(() =>
              handler(callbackWith(`reintersect_mcp_connect=${stale}`)),
            );

            expect(mobileLanding(app)).toEqual({
              landing: "com.reintersect.mobile:///settings/agents/connectors",
              search: { mcpConnect: "connected", connector: "connector_1" },
            });
            expect(new URL(web.headers.get("location") ?? "").origin).toBe(new URL(appUrl).origin);
            expect(completedFor).toEqual([APP_USER_ID, BRUNO_USER_ID]);
          }),
        ({ dispose }) => Effect.promise(dispose),
      );
    }).pipe(Effect.provide(redis));
  });
});
