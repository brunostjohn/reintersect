import type { BeginWorkspaceIntegrationOptions } from "@reintersect/effect/services";
import { RateLimiter } from "@effect/experimental";
import {
  HttpClient,
  type HttpClientRequest,
  HttpClientResponse,
  KeyValueStore,
} from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobs } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import {
  ConnectorResources,
  GithubReferences,
  GRANOLA_FOLDERS_FRESH_FOR,
  GranolaClient,
  isSealedSecret,
  LinearIssues,
  makeRedisKeyValueStoreKey,
  openIntegrationSecrets,
  RedisClientService,
  readGranolaFolders,
  sealIntegrationSecrets,
  WebPageCrawlScheduler,
  WebPages,
  WorkspaceIntegrations,
  writeGranolaFolders,
} from "@reintersect/effect/services";
import {
  AnalyticsTestLayer,
  AppSecretsEncryptionTestLayer,
  PosthogTest,
} from "@reintersect/effect/test";
import { type Context, Duration, Effect, Layer, Option, Redacted, TestClock } from "effect";
import { vi } from "vitest";
import { CurrentPaid, Paid } from "#middleware/paid/definition";
import { IntegrationsRPCLive } from "#routes/integrations";
import { IntegrationsRPC } from "#rpc";

vi.mock("#services/index", async () => {
  const { Context: EffectContext } = await import("effect");
  return { BetterAuth: EffectContext.GenericTag("IntegrationsGranolaTestBetterAuth") };
});

const API_KEY = "grn_workspace_key";

const GRANOLA_SECRETS = { tier: "workspace", ownerId: "org_1", provider: "Granola" } as const;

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

const GRANOLA_FOLDERS_BODY = {
  folders: [
    { id: "fol_1", name: "Design", parent_folder_id: null },
    { id: "fol_2", name: "Weekly", parent_folder_id: "fol_1" },
  ],
  hasMore: false,
  cursor: null,
};

const GRANOLA_FOLDERS = [
  { id: "fol_1", name: "Design", parentFolderId: null },
  { id: "fol_2", name: "Weekly", parentFolderId: "fol_1" },
];

const CACHED_FOLDERS = [{ id: "fol_cached", name: "Product", parentFolderId: null }];

const INTEGRATION_ID = "integration_1";

const memoryStore = KeyValueStore.KeyValueStore.pipe(Effect.provide(KeyValueStore.layerMemory));

const NOTES_PAGE = { notes: [], hasMore: false, cursor: null };

const WEBHOOK_ENDPOINT_CREATED = {
  id: "whe_1",
  object: "webhook_endpoint",
  url: "https://api.reintersect.com/integrations/granola/webhook/integration_1",
  url_redacted: false,
  events: ["note.generated", "note.edited", "note.access_granted"],
  folder_ids: [],
  scopes: ["workspace"],
  enabled: true,
  created_at: "2026-01-27T15:30:00Z",
  signing_secret: "whsec_1",
};

const connectedSpecifics = {
  accessToken: "grn_existing_key",
  webhookId: null,
  webhookSecret: null,
  lastDeliveryAt: null,
  pollCursorAt: null,
  revokedAt: null,
};

const granolaIntegration = (
  specifics: Record<string, unknown> | null,
  status: "Active" | "Revoked" = "Active",
) => ({
  id: "integration_1",
  organizationId: "org_1",
  status,
  metadata: null,
  githubProviderSpecifics: null,
  linearProviderSpecifics: null,
  granolaProviderSpecifics: specifics,
});

interface SentRequest {
  readonly method: string;
  readonly url: string;
  readonly authorization: string;
}

interface GranolaColumns {
  readonly accessToken?: string;
  readonly webhookId?: string | null;
  readonly webhookSecret?: string | null;
}

interface UpsertCall {
  readonly create: Record<string, unknown> & {
    readonly granolaProviderSpecifics?: { readonly create: GranolaColumns };
  };
  readonly update: Record<string, unknown> & {
    readonly granolaProviderSpecifics?: { readonly upsert: { readonly update: GranolaColumns } };
  };
}

interface UpdateCall {
  readonly where: { readonly id: string };
  readonly data: Record<string, unknown> & {
    readonly granolaProviderSpecifics?: { readonly update: GranolaColumns };
  };
}

const openGranola = (columns: GranolaColumns) =>
  openIntegrationSecrets(GRANOLA_SECRETS, columns).pipe(
    Effect.provide(AppSecretsEncryptionTestLayer),
  );

interface GranolaCalls {
  readonly sent: Array<SentRequest>;
  readonly upserts: Array<UpsertCall>;
  readonly updates: Array<UpdateCall>;
  readonly expires: Array<string>;
}

const calls = (): GranolaCalls => ({ sent: [], upserts: [], updates: [], expires: [] });

interface CacheLayerOptions {
  readonly store?: KeyValueStore.KeyValueStore;
  readonly expires?: Array<string>;
  readonly onExpire?: Effect.Effect<void>;
}

const cacheLayers = ({ store, expires = [], onExpire = Effect.void }: CacheLayerOptions) =>
  Layer.mergeAll(
    Option.match(Option.fromNullable(store), {
      onNone: () => KeyValueStore.layerMemory,
      onSome: (shared) => Layer.succeed(KeyValueStore.KeyValueStore, shared),
    }),
    Layer.succeed(RedisClientService, {
      expire: (key: string) =>
        Effect.sync(() => {
          expires.push(key);
        }).pipe(Effect.andThen(onExpire), Effect.as(true)),
    } as never),
  );

interface GranolaDependencyOptions extends GranolaCalls {
  readonly integration: unknown;
  readonly reply: (request: HttpClientRequest.HttpClientRequest) => Response;
  readonly store?: KeyValueStore.KeyValueStore;
  readonly onExpire?: Effect.Effect<void>;
}

const dependencies = ({
  integration,
  sent,
  upserts,
  updates,
  expires,
  reply,
  store,
  onExpire,
}: GranolaDependencyOptions) => {
  const http = Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request: HttpClientRequest.HttpClientRequest) => {
      sent.push({
        method: request.method,
        url: request.url,
        authorization: request.headers.authorization ?? "",
      });

      return Effect.succeed(HttpClientResponse.fromWeb(request, reply(request)));
    }),
  );

  return Layer.mergeAll(
    AppSecretsEncryptionTestLayer,
    cacheLayers({ store, expires, onExpire }),
    http,
    GranolaClient.Default.pipe(Layer.provide(http)),
    Layer.succeed(WorkspaceIntegrations, {
      begin: (call: BeginWorkspaceIntegrationOptions) => Effect.succeed({ authorizeUrl: call }),
      ensureFreshForOrg: () => Effect.succeed([]),
    } as unknown as Context.Tag.Service<typeof WorkspaceIntegrations>),
    Layer.succeed(PrismaService, {
      workspaceIntegration: {
        findUnique: () => Effect.succeed(integration),
        upsert: (call: UpsertCall) => {
          upserts.push(call);

          return Effect.succeed({ id: "integration_1" });
        },
        update: (call: UpdateCall) => {
          updates.push(call);

          return Effect.succeed({ id: call.where.id });
        },
      },
    } as never),
  );
};

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const noReply = () => json({}, 200);

interface IntegrationFailure {
  readonly _tag: string;
  readonly cause: { readonly _tag: string };
}

interface RunGranolaOptions extends GranolaDependencyOptions {
  readonly role?: string;
  readonly payload?: unknown;
}

const runGranola =
  (operation: "ConnectGranolaWorkspace" | "ListGranolaFolders" | "RegisterGranolaWebhook") =>
  ({ role = "owner", payload, ...dependency }: RunGranolaOptions) =>
    IntegrationsRPC.accessHandler(operation).pipe(
      Effect.flatMap((handler) =>
        (handler as unknown as (input: unknown) => Effect.Effect<unknown, IntegrationFailure>)(
          payload,
        ),
      ),
      Effect.provide(IntegrationsRPCLive.pipe(Layer.provide(dependencies(dependency)))),
      Effect.provideService(CurrentPaid, paidFor(role)),
      Effect.provideService(
        GithubReferences,
        GithubReferences.make({
          resolve: () => Effect.die("Unexpected GitHub lookup"),
          readMaterial: () => Effect.die("Unexpected GitHub material read"),
          search: () => Effect.die("Unexpected GitHub search"),
        }),
      ),
      Effect.provideService(
        LinearIssues,
        LinearIssues.make({
          resolve: () => Effect.die("Unexpected Linear lookup"),
          search: () => Effect.die("Unexpected Linear search"),
          resolveProject: () => Effect.die("Unexpected Linear project lookup"),
          resolveCycle: () => Effect.die("Unexpected Linear cycle lookup"),
          readIssueMaterial: () => Effect.die("Unexpected Linear material read"),
        }),
      ),
      Effect.provideService(
        ConnectorResources,
        ConnectorResources.make({
          resolveExternalReference: () => Effect.die("Unexpected reference resolution"),
          writeConnectorResourceSnapshot: () => Effect.die("Unexpected resource write"),
        }),
      ),
      Effect.provideService(BackgroundJobs, (() =>
        Effect.die("Unexpected job")) as unknown as Context.Tag.Service<typeof BackgroundJobs>),
      Effect.provideService(WebPages, {
        read: () => Effect.die("Unexpected web page read"),
      } as unknown as WebPages),
      Effect.provideService(WebPageCrawlScheduler, {
        scheduleCrawl: () => Effect.die("Unexpected web page crawl"),
      }),
      Effect.provide(RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory))),
    );

const runConnect = runGranola("ConnectGranolaWorkspace");
const runListFolders = runGranola("ListGranolaFolders");
const runRegister = runGranola("RegisterGranolaWebhook");

const connectPayload = { apiKey: Redacted.make(API_KEY) };

describe("integrations.connectGranolaWorkspace", () => {
  it.effect("verifies the key, stores it and answers with the integration", () =>
    Effect.gen(function* () {
      const recorded = calls();
      const posthog = yield* PosthogTest;

      const result = yield* runConnect({
        ...recorded,
        payload: connectPayload,
        integration: null,
        reply: () => json(NOTES_PAGE, 200),
      });
      const captures = yield* posthog.getCapturedEvents;

      expect(result).toStrictEqual({ integrationId: "integration_1" });
      expect(recorded.sent).toHaveLength(1);
      expect(recorded.sent[0]?.url).toContain("/notes");
      expect(recorded.sent[0]?.authorization).toBe(`Bearer ${API_KEY}`);
      const created = recorded.upserts[0]?.create.granolaProviderSpecifics?.create ?? {};

      expect(recorded.upserts).toHaveLength(2);
      expect(recorded.upserts[0]?.create).toMatchObject({
        provider: "Granola",
        accountLabel: "Granola",
        accountExternalId: null,
        granolaProviderSpecifics: { create: { webhookId: null, webhookSecret: null } },
      });
      expect(isSealedSecret(created.accessToken ?? "")).toBe(true);
      expect(JSON.stringify(recorded.upserts)).not.toContain(API_KEY);
      expect(yield* openGranola(created)).toMatchObject({ accessToken: API_KEY });
      expect(recorded.upserts[1]?.update).toMatchObject({ accountExternalId: "integration_1" });
      expect(captures.map(({ event }) => event)).toStrictEqual([
        "connection_started",
        "connection_created",
      ]);
    }).pipe(Effect.provide(AnalyticsTestLayer)),
  );

  it.effect("records the rejected reason and keeps the key out of the failure", () =>
    Effect.gen(function* () {
      const recorded = calls();
      const posthog = yield* PosthogTest;

      const error = yield* runConnect({
        ...recorded,
        payload: connectPayload,
        integration: null,
        reply: () => json({ message: "nope" }, 401),
      }).pipe(Effect.flip);
      const captures = yield* posthog.getCapturedEvents;

      expect(error._tag).toBe("IntegrationError");
      expect(error.cause._tag).toBe("IntegrationGrantRejectedCause");
      expect(JSON.stringify(error)).not.toContain(API_KEY);
      expect(recorded.upserts).toHaveLength(0);
      expect(captures.map(({ event }) => event)).toStrictEqual([
        "connection_started",
        "connection_failed",
      ]);
      expect(captures[1]?.properties).toMatchObject({
        toolkit_slug: "granola",
        scope: "workspace",
        reason: "integration-rejected",
      });
      expect(JSON.stringify(captures)).not.toContain(API_KEY);
    }).pipe(Effect.provide(AnalyticsTestLayer)),
  );

  it.effect("keeps the registered webhook when the workspace reconnects with a new key", () =>
    Effect.gen(function* () {
      const recorded = calls();

      yield* runConnect({
        ...recorded,
        payload: connectPayload,
        integration: granolaIntegration({
          ...connectedSpecifics,
          webhookId: "whe_1",
          webhookSecret: "whsec_1",
        }),
        reply: () => json(NOTES_PAGE, 200),
      });

      const updated = recorded.upserts[0]?.update.granolaProviderSpecifics?.upsert.update ?? {};

      expect(recorded.upserts).toHaveLength(1);
      expect(recorded.upserts[0]?.update).toMatchObject({ accountExternalId: "integration_1" });
      expect(isSealedSecret(updated.webhookSecret ?? "")).toBe(true);
      expect(yield* openGranola(updated)).toMatchObject({
        accessToken: API_KEY,
        webhookId: "whe_1",
        webhookSecret: "whsec_1",
      });
    }).pipe(Effect.provide(AnalyticsTestLayer)),
  );

  it.effect("refuses a plain member before calling Granola", () =>
    Effect.gen(function* () {
      const recorded = calls();

      const error = yield* runConnect({
        ...recorded,
        payload: connectPayload,
        integration: null,
        reply: noReply,
        role: "member",
      }).pipe(Effect.flip);

      expect(error._tag).toBe("UnauthorizedError");
      expect(recorded.sent).toHaveLength(0);
    }).pipe(Effect.provide(AnalyticsTestLayer)),
  );
});

describe("integrations.listGranolaFolders", () => {
  it.effect("lists the folders Granola returned for the stored key and caches them", () =>
    Effect.gen(function* () {
      const recorded = calls();
      const store = yield* memoryStore;

      const result = yield* runListFolders({
        ...recorded,
        store,
        integration: granolaIntegration(connectedSpecifics),
        reply: () => json(GRANOLA_FOLDERS_BODY, 200),
      });
      const entry = yield* readGranolaFolders(INTEGRATION_ID).pipe(
        Effect.provide(cacheLayers({ store })),
      );

      expect(result).toStrictEqual({ folders: GRANOLA_FOLDERS, cached: false });
      expect(recorded.sent[0]?.authorization).toBe(`Bearer ${connectedSpecifics.accessToken}`);
      expect(Option.getOrNull(entry)?.folders).toStrictEqual(GRANOLA_FOLDERS);
      expect(recorded.expires).toStrictEqual([
        makeRedisKeyValueStoreKey(`granola-folders::${INTEGRATION_ID}`),
      ]);
    }).pipe(Effect.provide(AnalyticsTestLayer)),
  );

  it.effect("opens a sealed key before calling Granola", () =>
    Effect.gen(function* () {
      const recorded = calls();
      const sealed = yield* sealIntegrationSecrets(GRANOLA_SECRETS, connectedSpecifics).pipe(
        Effect.provide(AppSecretsEncryptionTestLayer),
      );

      const result = yield* runListFolders({
        ...recorded,
        integration: granolaIntegration(sealed),
        reply: () => json(GRANOLA_FOLDERS_BODY, 200),
      });

      expect(isSealedSecret(sealed.accessToken)).toBe(true);
      expect(result).toStrictEqual({ folders: GRANOLA_FOLDERS, cached: false });
      expect(recorded.sent[0]?.authorization).toBe(`Bearer ${connectedSpecifics.accessToken}`);
    }).pipe(Effect.provide(AnalyticsTestLayer)),
  );

  it.effect("answers a fresh cache entry without calling Granola", () =>
    Effect.gen(function* () {
      const recorded = calls();
      const store = yield* memoryStore;

      yield* writeGranolaFolders(INTEGRATION_ID, CACHED_FOLDERS).pipe(
        Effect.provide(cacheLayers({ store })),
      );

      const result = yield* runListFolders({
        ...recorded,
        store,
        integration: granolaIntegration(connectedSpecifics),
        reply: noReply,
      });

      expect(result).toStrictEqual({ folders: CACHED_FOLDERS, cached: false });
      expect(recorded.sent).toHaveLength(0);
    }).pipe(Effect.provide(AnalyticsTestLayer)),
  );

  it.effect("answers a stale entry as cached and refreshes the folders in the background", () =>
    Effect.gen(function* () {
      const recorded = calls();
      const store = yield* memoryStore;
      const refreshed = yield* Effect.makeLatch();

      yield* writeGranolaFolders(INTEGRATION_ID, CACHED_FOLDERS).pipe(
        Effect.provide(cacheLayers({ store })),
      );
      yield* TestClock.adjust(Duration.sum(GRANOLA_FOLDERS_FRESH_FOR, Duration.minutes(1)));

      const result = yield* runListFolders({
        ...recorded,
        store,
        onExpire: refreshed.open,
        integration: granolaIntegration(connectedSpecifics),
        reply: () => json(GRANOLA_FOLDERS_BODY, 200),
      });

      yield* refreshed.await;

      const entry = yield* readGranolaFolders(INTEGRATION_ID).pipe(
        Effect.provide(cacheLayers({ store })),
      );

      expect(result).toStrictEqual({ folders: CACHED_FOLDERS, cached: true });
      expect(recorded.sent).toHaveLength(1);
      expect(Option.getOrNull(entry)?.folders).toStrictEqual(GRANOLA_FOLDERS);
    }).pipe(Effect.provide(AnalyticsTestLayer)),
  );

  it.effect("fails with the not-configured cause when Granola is missing or inactive", () =>
    Effect.gen(function* () {
      const recorded = calls();

      const missing = yield* runListFolders({
        ...recorded,
        integration: null,
        reply: noReply,
      }).pipe(Effect.flip);
      const inactive = yield* runListFolders({
        ...recorded,
        integration: granolaIntegration(connectedSpecifics, "Revoked"),
        reply: noReply,
      }).pipe(Effect.flip);

      expect(missing.cause._tag).toBe("IntegrationNotConfiguredCause");
      expect(inactive.cause._tag).toBe("IntegrationNotConfiguredCause");
      expect(recorded.sent).toHaveLength(0);
    }).pipe(Effect.provide(AnalyticsTestLayer)),
  );
});

describe("integrations.registerGranolaWebhook", () => {
  it.effect("stores the webhook id and secret and captures the registered outcome", () =>
    Effect.gen(function* () {
      const recorded = calls();
      const posthog = yield* PosthogTest;

      const result = yield* runRegister({
        ...recorded,
        integration: granolaIntegration(connectedSpecifics),
        reply: () => json(WEBHOOK_ENDPOINT_CREATED, 201),
      });
      const captures = yield* posthog.getCapturedEvents;

      expect(result).toStrictEqual({ registered: true });
      expect(recorded.sent[0]?.method).toBe("POST");
      expect(recorded.sent[0]?.url).toContain("/webhook-endpoints");
      const stored = recorded.updates[0]?.data.granolaProviderSpecifics?.update ?? {};

      expect(recorded.updates).toHaveLength(1);
      expect(recorded.updates[0]?.data).toMatchObject({
        metadata: {
          granola: { webhookRegistered: true, webhookReason: null, lastDeliveryAt: null },
        },
        granolaProviderSpecifics: { update: { webhookId: "whe_1" } },
      });
      expect(isSealedSecret(stored.webhookSecret ?? "")).toBe(true);
      expect(JSON.stringify(recorded.updates)).not.toContain("whsec_1");
      expect(yield* openGranola(stored)).toStrictEqual({
        webhookId: "whe_1",
        webhookSecret: "whsec_1",
      });
      expect(captures.map(({ event }) => event)).toStrictEqual(["granola_webhook_registered"]);
      expect(captures[0]?.properties).toMatchObject({ registered: true });
      expect(JSON.stringify(captures)).not.toContain("whsec_1");
    }).pipe(Effect.provide(AnalyticsTestLayer)),
  );

  it.effect("answers registered without calling Granola again once a webhook exists", () =>
    Effect.gen(function* () {
      const recorded = calls();
      const posthog = yield* PosthogTest;

      const result = yield* runRegister({
        ...recorded,
        integration: granolaIntegration({ ...connectedSpecifics, webhookId: "whe_1" }),
        reply: noReply,
      });
      const captures = yield* posthog.getCapturedEvents;

      expect(result).toStrictEqual({ registered: true });
      expect(recorded.sent).toHaveLength(0);
      expect(recorded.updates).toHaveLength(0);
      expect(captures).toHaveLength(0);
    }).pipe(Effect.provide(AnalyticsTestLayer)),
  );

  it.effect("records the plan and scope refusals on the integration state", () =>
    Effect.gen(function* () {
      const offPlan = calls();
      const offScope = calls();
      const posthog = yield* PosthogTest;

      const planResult = yield* runRegister({
        ...offPlan,
        integration: granolaIntegration(connectedSpecifics),
        reply: () => json({ message: "not on this plan" }, 404),
      });
      const scopeResult = yield* runRegister({
        ...offScope,
        integration: granolaIntegration(connectedSpecifics),
        reply: () => json({ message: "scope disabled" }, 403),
      });
      const captures = yield* posthog.getCapturedEvents;

      expect(planResult).toStrictEqual({ registered: false, reason: "plan" });
      expect(scopeResult).toStrictEqual({ registered: false, reason: "scope" });
      expect(offPlan.updates[0]?.data).toMatchObject({
        metadata: { granola: { webhookRegistered: false, webhookReason: "plan" } },
      });
      expect(offPlan.updates[0]?.data.granolaProviderSpecifics).toBeUndefined();
      expect(offScope.updates[0]?.data).toMatchObject({
        metadata: { granola: { webhookRegistered: false, webhookReason: "scope" } },
      });
      expect(captures.map(({ properties }) => properties?.reason)).toStrictEqual(["plan", "scope"]);
    }).pipe(Effect.provide(AnalyticsTestLayer)),
  );
});
