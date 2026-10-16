import type { PutAppScriptOptions } from "@reintersect/effect/services";
import { HttpApi, HttpLayerRouter, HttpServer } from "@effect/platform";
import { NodeContext } from "@effect/platform-node";
import { describe, expect, it } from "@effect/vitest";
import { ReintersectApiInvalidRequestError } from "@reintersect/api";
import {
  ReintersectAppDevAppsApi,
  ReintersectAppEnvApi,
  ReintersectAppVersionsApi,
} from "@reintersect/api/apps";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import {
  AppRuntime,
  AppWebhookSigner,
  deployedInConversation,
  issueAppBuilderToken,
  RedisClientService,
  revokeAppBuilderToken,
} from "@reintersect/effect/services";
import { AppSecretsEncryptionTestLayer, PosthogTest } from "@reintersect/effect/test";
import { Duration, Effect, Layer, Redacted } from "effect";
import { vi } from "vitest";
import { ReintersectAppVersionsApiLive } from "#apps/deploy/versionsApi";
import { ReintersectAppDevAppsApiLive } from "#apps/registry/devAppsApi";
import { ReintersectAppDeveloperMiddlewareLive } from "#apps/registry/developerMiddleware";
import { ReintersectAppEnvApiLive } from "#apps/registry/envApi";
import {
  RegistryRpcServicesTestLayer,
  RegistryTestLayer,
  seedRegistryApp,
} from "#apps/registry/testFixtures";
import { BUNDLE, recordingCloudflare } from "#apps/runtime/testFixtures";
import { cliBetterAuth, RateLimiterTestLayer } from "#cli/testFixtures";

vi.mock("#services/index", async () => {
  const { Context: MockContext } = await import("effect");

  return {
    BetterAuth: MockContext.GenericTag("@reintersect/backend/services/betterAuth/BetterAuth"),
  };
});

interface JsonResponse {
  readonly status: number;
  readonly body: Record<string, unknown>;
}

interface UploadOptions {
  readonly appId: string;
  readonly slug: string;
  readonly token: string;
  readonly target: "preview" | "production";
}

const ORIGIN = "http://backend.test";

const CONVERSATION_ID = "conversation_builder";

const hostedManifest = {
  schemaVersion: 1,
  name: "Launchpad",
  slug: "launchpad",
  hosting: "reintersect",
  scopes: ["replies:write"],
  egressHosts: ["api.vercel.com"],
  domains: [],
  env: [],
  blocks: [],
  references: [],
  messageActions: [],
  events: [],
};

const AgentTestApi = HttpApi.make("ReintersectAppApi")
  .add(ReintersectAppDevAppsApi)
  .add(ReintersectAppVersionsApi)
  .add(ReintersectAppEnvApi)
  .addError(ReintersectApiInvalidRequestError);

const AgentHandlersLive = Layer.mergeAll(
  ReintersectAppDevAppsApiLive,
  ReintersectAppVersionsApiLive,
  ReintersectAppEnvApiLive,
).pipe(Layer.provideMerge(ReintersectAppDeveloperMiddlewareLive));

const memoryRedis = () => {
  const store = new Map<string, string>();

  return Layer.succeed(RedisClientService, {
    has: (key: string) => Effect.sync(() => store.has(key)),
    get: (key: string) => Effect.sync(() => store.get(key) ?? null),
    set: (key: string, value: string) =>
      Effect.sync(() => {
        store.set(key, value);

        return true as const;
      }),
    delete: (key: string) => Effect.sync(() => (store.delete(key) ? 1 : 0)),
  } as never);
};

const agentTestLayer = (scripts: Array<PutAppScriptOptions>) =>
  Layer.mergeAll(
    AppRuntime.DefaultWithoutDependencies.pipe(
      Layer.provide(Layer.merge(recordingCloudflare(scripts), AppSecretsEncryptionTestLayer)),
      Layer.provideMerge(RegistryTestLayer),
    ),
    RegistryRpcServicesTestLayer,
    memoryRedis(),
    cliBetterAuth({ created: [] }),
    RateLimiterTestLayer,
    AppWebhookSigner.Default,
    NodeContext.layer,
  );

const makeClient = Effect.gen(function* () {
  const services = yield* Effect.context<Layer.Layer.Context<typeof AgentHandlersLive>>();

  const { handler, dispose } = HttpLayerRouter.toWebHandler(
    HttpLayerRouter.addHttpApi(AgentTestApi).pipe(
      Layer.provide(AgentHandlersLive),
      Layer.provide(
        Layer.mergeAll(Layer.succeedContext(services), HttpServer.layerContext, NodeContext.layer),
      ),
    ),
    { disableLogger: true },
  );

  yield* Effect.addFinalizer(() => Effect.promise(dispose));

  const send = (path: string, init: RequestInit) =>
    Effect.promise(async (): Promise<JsonResponse> => {
      const response = await handler(new Request(`${ORIGIN}${path}`, init));
      const text = await response.text();

      return { status: response.status, body: text === "" ? {} : JSON.parse(text) };
    });

  return {
    syncDev: (token: string) =>
      send("/v0/apps/dev?reveal=signing-secret", {
        method: "PUT",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify({ manifest: hostedManifest }),
      }),
    upload: ({ appId, slug, token, target }: UploadOptions) => {
      const form = new FormData();

      form.set("bundle", new Blob([BUNDLE], { type: "text/javascript" }), "app.mjs");
      form.set("manifest", JSON.stringify({ ...hostedManifest, slug }));
      form.set("compatDate", "2026-10-01");
      form.set("target", target);

      return send(`/v0/apps/${appId}/versions`, {
        method: "POST",
        headers: { authorization: `Bearer ${token}` },
        body: form,
      });
    },
    setEnv: (appId: string, token: string, target: "preview" | "production") =>
      send(`/v0/apps/${appId}/env/${target}/TEAM`, {
        method: "PUT",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify({ value: "launch", secret: false }),
      }),
  };
});

const agentToken = (memberId: string, userId: string) =>
  issueAppBuilderToken({
    grant: { memberId, userId, workspaceId: REINTERSECT_ORG_ID, conversationId: CONVERSATION_ID },
    lifetime: Duration.minutes(40),
  });

const capturedEvents = (name: string) =>
  Effect.flatMap(PosthogTest, ({ getCapturedEvents }) => getCapturedEvents).pipe(
    Effect.map((events) => events.filter(({ event }) => event === name)),
  );

describe("agent builder tokens on the developer API", () => {
  it.scopedLive(
    "sync the member's dev app without its signing secret and deploy previews only",
    () =>
      Effect.gen(function* () {
        const client = yield* makeClient;
        const issued = yield* agentToken(BRUNO_MEMBER_ID, BRUNO_USER_ID);
        const token = Redacted.value(issued.token);

        const synced = yield* client.syncDev(token);
        const appId = String(synced.body.appId);
        const slug = String(synced.body.slug);
        const preview = yield* client.upload({ appId, slug, token, target: "preview" });
        const production = yield* client.upload({ appId, slug, token, target: "production" });
        const previewEnv = yield* client.setEnv(appId, token, "preview");
        const productionEnv = yield* client.setEnv(appId, token, "production");
        const deployments = yield* capturedEvents("app_hosted_deployed");
        const created = yield* capturedEvents("app_created");
        const remembered = yield* deployedInConversation({
          conversationId: CONVERSATION_ID,
          versionId: String(preview.body.id),
        });
        const elsewhere = yield* deployedInConversation({
          conversationId: "another-conversation",
          versionId: String(preview.body.id),
        });

        expect(synced).toMatchObject({ status: 200, body: { created: true } });
        expect(synced.body).not.toHaveProperty("signingSecret");
        expect(preview).toMatchObject({ status: 200, body: { target: "preview", appId } });
        expect(remembered).toBe(true);
        expect(elsewhere).toBe(false);
        expect(production).toMatchObject({
          status: 403,
          body: { _tag: "ReintersectAppDeployTargetForbiddenError" },
        });
        expect(previewEnv.status).toBe(200);
        expect(productionEnv).toMatchObject({
          status: 403,
          body: { _tag: "ReintersectAppDeployTargetForbiddenError" },
        });
        expect(created.map(({ properties }) => properties)).toEqual([
          expect.objectContaining({ app_id: appId, created_via: "agent_builder" }),
        ]);
        expect(deployments.map(({ properties }) => properties)).toEqual([
          expect.objectContaining({
            app_id: appId,
            target: "preview",
            source: "deploy",
            created_via: "agent_builder",
          }),
        ]);
      }).pipe(Effect.provide(agentTestLayer([]))),
  );

  it.scopedLive("never reach an app the member does not own, even for a workspace admin", () =>
    Effect.gen(function* () {
      const client = yield* makeClient;
      const app = yield* seedRegistryApp({
        slug: "fabia-app",
        hosting: "Hosted",
        ownerMemberId: FABIA_MEMBER_ID,
      });
      const issued = yield* agentToken(AUSTIN_MEMBER_ID, AUSTIN_USER_ID);

      const refused = yield* client.upload({
        appId: app.id,
        slug: app.slug,
        token: Redacted.value(issued.token),
        target: "preview",
      });

      expect(refused).toMatchObject({ status: 404, body: { _tag: "ReintersectAppNotFoundError" } });
    }).pipe(Effect.provide(agentTestLayer([]))),
  );

  it.scopedLive("refuse revoked tokens and tokens whose member was deactivated", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const client = yield* makeClient;
      const revoked = yield* agentToken(BRUNO_MEMBER_ID, BRUNO_USER_ID);
      const inactive = yield* agentToken(AUSTIN_MEMBER_ID, AUSTIN_USER_ID);
      const forged = yield* agentToken(AUSTIN_MEMBER_ID, BRUNO_USER_ID);

      yield* revokeAppBuilderToken(revoked.token);
      yield* db.member.update({ where: { id: AUSTIN_MEMBER_ID }, data: { deactivated: true } });

      const afterRevoke = yield* client.syncDev(Redacted.value(revoked.token));
      const afterDeactivation = yield* client.syncDev(Redacted.value(inactive.token));
      const mismatched = yield* client.syncDev(Redacted.value(forged.token));
      const unknown = yield* client.syncDev("reibld_unknown");

      expect(afterRevoke).toMatchObject({
        status: 401,
        body: { message: "The agent token is invalid or expired." },
      });
      expect(afterDeactivation).toMatchObject({
        status: 401,
        body: { message: "The agent's member is inactive." },
      });
      expect(mismatched.status).toBe(401);
      expect(unknown.status).toBe(401);
    }).pipe(Effect.provide(agentTestLayer([]))),
  );
});
