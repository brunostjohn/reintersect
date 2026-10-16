import type { ReintersectAppManifestEncoded } from "@reintersect/api/apps";
import type { PutAppScriptOptions } from "@reintersect/effect/services";
import { RateLimiter } from "@effect/experimental";
import { HttpApi, HttpLayerRouter, HttpServer } from "@effect/platform";
import { NodeContext } from "@effect/platform-node";
import { describe, expect, it } from "@effect/vitest";
import { ReintersectApiInvalidRequestError } from "@reintersect/api";
import {
  ReintersectAppDeployTokensApi,
  ReintersectAppEnvApi,
  ReintersectAppManifestsApi,
  ReintersectAppVersionsApi,
} from "@reintersect/api/apps";
import { PrismaService } from "@reintersect/database";
import {
  AppRuntime,
  AppRuntimeCloudflareError,
  CloudflareAppsClient,
} from "@reintersect/effect/services";
import { AppSecretsEncryptionTestLayer, PosthogTest } from "@reintersect/effect/test";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { ReintersectAppDeveloperMiddlewareLive } from "#apps/registry/developerMiddleware";
import { ReintersectAppEnvApiLive } from "#apps/registry/envApi";
import { ReintersectAppManifestsApiLive } from "#apps/registry/manifestsApi";
import {
  RegistryTestLayer,
  seedRegistryApp,
  seedRegistryInstall,
} from "#apps/registry/testFixtures";
import {
  BUNDLE,
  BUNDLE_SHA,
  recordingCloudflare,
  seedHostedApp,
  seedHostedVersion,
} from "#apps/runtime/testFixtures";
import { BetterAuth } from "#services/index";
import { ReintersectAppDeployTokensApiLive } from "./deployTokensApi";
import {
  COMMIT_SHA,
  githubClaims,
  githubOidcTestLayer,
  githubRepositoriesTestLayer,
  memoryRedis,
  pullRequestClaims,
  seedGithubTrust,
  signGithubOidcToken,
} from "./testFixtures";
import { ReintersectAppVersionsApiLive } from "./versionsApi";

vi.mock("#services/index", async () => {
  const { Context: MockContext } = await import("effect");

  return {
    BetterAuth: MockContext.GenericTag("@reintersect/backend/services/betterAuth/BetterAuth"),
  };
});

interface JsonResponse {
  readonly status: number;
  readonly headers: Headers;
  readonly body: Record<string, unknown>;
}

interface SetEnvOptions {
  readonly appId: string;
  readonly token: string;
  readonly target: "preview" | "production";
  readonly key: string;
  readonly value: string;
  readonly secret: boolean;
}

interface UploadOptions {
  readonly appId: string;
  readonly token: string;
  readonly target: "preview" | "production";
  readonly manifest?: Partial<ReintersectAppManifestEncoded>;
}

const ORIGIN = "http://backend.test";

const DeployTestApi = HttpApi.make("ReintersectAppApi")
  .add(ReintersectAppDeployTokensApi)
  .add(ReintersectAppManifestsApi)
  .add(ReintersectAppVersionsApi)
  .add(ReintersectAppEnvApi)
  .addError(ReintersectApiInvalidRequestError);

const DeployHandlersLive = Layer.mergeAll(
  ReintersectAppDeployTokensApiLive,
  ReintersectAppManifestsApiLive,
  ReintersectAppVersionsApiLive,
  ReintersectAppEnvApiLive,
).pipe(Layer.provideMerge(ReintersectAppDeveloperMiddlewareLive));

const selfHostedManifest = {
  schemaVersion: 1,
  name: "Acme Deploys",
  slug: "acme-deploys",
  hosting: "self",
  endpoint: { url: "https://acme.example.com/reintersect" },
  scopes: ["replies:write"],
  egressHosts: [],
  domains: [],
  env: [],
  blocks: [],
  references: [],
  messageActions: [],
  events: [],
};

const hostedManifest = {
  ...selfHostedManifest,
  name: "Launchpad",
  slug: "launchpad",
  hosting: "reintersect",
  endpoint: undefined,
  egressHosts: ["api.vercel.com"],
};

const flakyCloudflare = (scripts: Array<PutAppScriptOptions>, outage: { remaining: number }) =>
  Layer.succeed(
    CloudflareAppsClient,
    CloudflareAppsClient.make({
      putBundle: () => Effect.void,
      getBundle: () => Effect.succeed(BUNDLE),
      putScript: (options) =>
        Effect.suspend(() => {
          if (outage.remaining === 0) return Effect.sync(() => void scripts.push(options));

          outage.remaining -= 1;

          return Effect.fail(
            new AppRuntimeCloudflareError({
              operation: "putScript",
              reason: "Unavailable",
              status: 503,
            }),
          );
        }),
      deleteScripts: () => Effect.void,
    }),
  );

const deployTestLayer = (
  scripts: Array<PutAppScriptOptions>,
  cloudflare: Layer.Layer<CloudflareAppsClient> = recordingCloudflare(scripts),
) =>
  Layer.mergeAll(
    AppRuntime.DefaultWithoutDependencies.pipe(
      Layer.provide(Layer.merge(cloudflare, AppSecretsEncryptionTestLayer)),
      Layer.provideMerge(RegistryTestLayer),
    ),
    githubOidcTestLayer(),
    githubRepositoriesTestLayer(),
    memoryRedis(new Map()),
    RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
    Layer.succeed(BetterAuth, {} as never),
    NodeContext.layer,
  );

const makeClient = Effect.gen(function* () {
  const services = yield* Effect.context<Layer.Layer.Context<typeof DeployHandlersLive>>();

  const { handler, dispose } = HttpLayerRouter.toWebHandler(
    HttpLayerRouter.addHttpApi(DeployTestApi).pipe(
      Layer.provide(DeployHandlersLive),
      Layer.provide(
        Layer.mergeAll(Layer.succeedContext(services), HttpServer.layerContext, NodeContext.layer),
      ),
    ),
    { disableLogger: true },
  );

  yield* Effect.addFinalizer(() => Effect.promise(dispose));

  const send = (request: Request) =>
    Effect.promise(async (): Promise<JsonResponse> => {
      const response = await handler(request);

      const text = await response.text();

      return {
        status: response.status,
        headers: response.headers,
        body: text === "" ? {} : JSON.parse(text),
      };
    });

  const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

  const exchangeResponse = (appId: string, overrides: Readonly<Record<string, unknown>> = {}) =>
    Effect.promise(() => signGithubOidcToken({ claims: githubClaims(overrides) })).pipe(
      Effect.flatMap((token) =>
        send(
          new Request(`${ORIGIN}/v0/apps/deploy-tokens/oidc`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ appId, token }),
          }),
        ),
      ),
    );

  return {
    listEnv: (appId: string, token: string, query = "") =>
      send(new Request(`${ORIGIN}/v0/apps/${appId}/env${query}`, { headers: bearer(token) })),
    setEnv: ({ appId, token, target, key, value, secret }: SetEnvOptions) =>
      send(
        new Request(`${ORIGIN}/v0/apps/${appId}/env/${target}/${key}`, {
          method: "PUT",
          headers: { ...bearer(token), "content-type": "application/json" },
          body: JSON.stringify({ value, secret }),
        }),
      ),
    removeEnv: (appId: string, token: string, path: string) =>
      send(
        new Request(`${ORIGIN}/v0/apps/${appId}/env/${path}`, {
          method: "DELETE",
          headers: bearer(token),
        }),
      ),
    exchangeResponse,
    exchange: (appId: string, overrides: Readonly<Record<string, unknown>> = {}) =>
      exchangeResponse(appId, overrides).pipe(Effect.map(({ body }) => String(body.deployToken))),
    sync: (appId: string, token: string, target: "preview" | "production") =>
      send(
        new Request(`${ORIGIN}/v0/apps/${appId}/manifest`, {
          method: "PUT",
          headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
          body: JSON.stringify({ manifest: selfHostedManifest, target }),
        }),
      ),
    upload: ({ appId, token, target, manifest = {} }: UploadOptions) => {
      const form = new FormData();

      form.set("bundle", new Blob([BUNDLE], { type: "text/javascript" }), "app.mjs");
      form.set("manifest", JSON.stringify({ ...hostedManifest, ...manifest }));
      form.set("compatDate", "2026-10-01");
      form.set("target", target);

      return send(
        new Request(`${ORIGIN}/v0/apps/${appId}/versions`, {
          method: "POST",
          headers: { authorization: `Bearer ${token}` },
          body: form,
        }),
      );
    },
  };
});

const hostedEvents = Effect.flatMap(PosthogTest, ({ getCapturedEvents }) => getCapturedEvents).pipe(
  Effect.map((events) => events.filter(({ event }) => event === "app_hosted_deployed")),
);

const releaseEvents = Effect.flatMap(
  PosthogTest,
  ({ getCapturedEvents }) => getCapturedEvents,
).pipe(
  Effect.map((events) =>
    events.filter(({ event }) => ["app_hosted_deployed", "app_version_published"].includes(event)),
  ),
);

describe("app deploy HTTP endpoints", () => {
  it.scopedLive("marks deploy token responses as uncacheable", () =>
    Effect.gen(function* () {
      const client = yield* makeClient;
      const app = yield* seedRegistryApp();

      yield* seedGithubTrust({ appId: app.id, ref: "refs/heads/main" });

      const issued = yield* client.exchangeResponse(app.id);
      const untrusted = yield* client.exchangeResponse("app_missing");

      expect(issued.status).toBe(200);
      expect(issued.headers.get("cache-control")).toBe("no-store");
      expect(issued.headers.get("pragma")).toBe("no-cache");
      expect(untrusted.status).not.toBe(200);
      expect(untrusted.headers.get("cache-control")).toBe("no-store");
    }).pipe(Effect.provide(deployTestLayer([]))),
  );

  it.scopedLive("syncs manifests with deploy tokens and keeps pull requests on previews", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const client = yield* makeClient;
      const app = yield* seedRegistryApp();
      const trust = yield* seedGithubTrust({ appId: app.id, ref: "refs/heads/main" });

      const branchToken = yield* client.exchange(app.id);
      const pullRequestToken = yield* client.exchange(app.id, pullRequestClaims);
      const preview = yield* client.sync(app.id, pullRequestToken, "preview");
      const refused = yield* client.sync(app.id, pullRequestToken, "production");
      const published = yield* client.sync(app.id, branchToken, "production");
      const version = yield* db.appVersion.findFirstOrThrow({
        where: { appId: app.id, status: "Published" },
        select: { createdVia: true, githubRepository: true, githubRef: true, githubSha: true },
      });

      yield* db.appGithubTrust.delete({ where: { id: trust.id } });

      const revoked = yield* client.sync(app.id, branchToken, "production");
      const forged = yield* client.sync(app.id, "reidep_forged", "preview");

      expect(preview).toMatchObject({
        status: 200,
        body: { status: "preview", target: "preview", playgroundUrl: null },
      });
      expect(refused).toMatchObject({
        status: 403,
        body: {
          _tag: "ReintersectAppDeployTargetForbiddenError",
          message: "This deploy token can only change previews.",
        },
      });
      expect(published).toMatchObject({ status: 200, body: { status: "published" } });
      expect(version).toEqual({
        createdVia: "GithubOidc",
        githubRepository: "acme/deploys",
        githubRef: "refs/heads/main",
        githubSha: COMMIT_SHA,
      });
      expect(revoked).toMatchObject({
        status: 401,
        body: { message: "The repository is no longer trusted to deploy this app." },
      });
      expect(forged).toMatchObject({
        status: 401,
        body: { message: "The deploy token is invalid or expired." },
      });
    }).pipe(Effect.provide(deployTestLayer([]))),
  );

  it.scopedLive("returns the effective target and rechecks it on every request", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const client = yield* makeClient;
      const app = yield* seedRegistryApp();
      const trust = yield* seedGithubTrust({ appId: app.id });

      const production = yield* client.exchangeResponse(app.id);
      const scheduled = yield* client.exchangeResponse(app.id, { event_name: "schedule" });
      const token = String(production.body.deployToken);

      yield* db.appGithubTrust.update({
        where: { id: trust.id },
        data: { defaultBranch: "trunk" },
      });

      const refused = yield* client.sync(app.id, token, "production");
      const preview = yield* client.sync(app.id, token, "preview");

      expect(production).toMatchObject({ status: 200, body: { previewOnly: false } });
      expect(scheduled).toMatchObject({ status: 200, body: { previewOnly: true } });
      expect(refused).toMatchObject({
        status: 403,
        body: { _tag: "ReintersectAppDeployTargetForbiddenError" },
      });
      expect(preview).toMatchObject({ status: 200, body: { target: "preview" } });
    }).pipe(Effect.provide(deployTestLayer([]))),
  );

  it.scopedLive("uploads a hosted bundle, publishes it and deploys its script right after", () => {
    const scripts: Array<PutAppScriptOptions> = [];

    return Effect.gen(function* () {
      const db = yield* PrismaService;
      const client = yield* makeClient;
      const app = yield* seedHostedApp();
      const current = yield* seedHostedVersion({ appId: app.id, number: 1, status: "Published" });
      const install = yield* seedRegistryInstall({
        appId: app.id,
        versionId: current.id,
        kind: "Workspace",
        scopes: ["replies:write"],
      });

      yield* seedGithubTrust({ appId: app.id, ref: "refs/heads/main" });

      const token = yield* client.exchange(app.id);
      const deployed = yield* client.upload({ appId: app.id, token, target: "production" });
      const retried = yield* client.upload({ appId: app.id, token, target: "production" });
      const moved = yield* db.appInstall.findUniqueOrThrow({
        where: { id: install.id },
        select: { versionId: true, status: true },
      });
      const version = yield* db.appVersion.findUniqueOrThrow({
        where: { id: String(deployed.body.id) },
        select: { githubRef: true, githubSha: true, compatDate: true },
      });
      const events = yield* hostedEvents;

      expect(deployed).toMatchObject({
        status: 200,
        body: {
          appId: app.id,
          number: 2,
          status: "published",
          target: "production",
          bundleSha: BUNDLE_SHA,
          reconsentRequired: false,
        },
      });
      expect(retried.body.id).toBe(deployed.body.id);
      expect(moved).toEqual({ versionId: deployed.body.id, status: "Active" });
      expect(version).toEqual({
        githubRef: "refs/heads/main",
        githubSha: COMMIT_SHA,
        compatDate: "2026-10-01",
      });
      expect(scripts.map(({ script }) => script)).toEqual([`app_${app.id}_v2`, `app_${app.id}_v2`]);
      expect(events.map(({ properties }) => properties)).toEqual([
        expect.objectContaining({
          version_id: deployed.body.id,
          target: "production",
          created_via: "github_action",
        }),
        expect.objectContaining({ version_id: deployed.body.id, target: "production" }),
      ]);
      expect(new Set(events.map(({ uuid }) => uuid)).size).toBe(1);
    }).pipe(Effect.provide(deployTestLayer(scripts)));
  });

  it.scopedLive("records a release only once its hosted deploy succeeds, re-runs included", () => {
    const scripts: Array<PutAppScriptOptions> = [];
    const outage = { remaining: 1 };

    return Effect.gen(function* () {
      const db = yield* PrismaService;
      const client = yield* makeClient;
      const app = yield* seedHostedApp();
      const current = yield* seedHostedVersion({ appId: app.id, number: 1, status: "Published" });
      const install = yield* seedRegistryInstall({
        appId: app.id,
        versionId: current.id,
        kind: "Workspace",
        scopes: ["replies:write"],
      });
      const stateOf = Effect.all({
        versions: db.appVersion.findMany({
          where: { appId: app.id },
          orderBy: { number: "asc" },
          select: { number: true, status: true },
        }),
        install: db.appInstall.findUniqueOrThrow({
          where: { id: install.id },
          select: { versionId: true },
        }),
      });

      yield* seedGithubTrust({ appId: app.id, ref: "refs/heads/main" });

      const token = yield* client.exchange(app.id);
      const failed = yield* client.upload({ appId: app.id, token, target: "production" });
      const afterFailure = yield* releaseEvents;
      const failedState = yield* stateOf;
      const rerun = yield* client.upload({ appId: app.id, token, target: "production" });
      const afterRerun = yield* releaseEvents;
      const rerunState = yield* stateOf;

      expect(failed.status).toBe(503);
      expect(afterFailure).toEqual([]);
      expect(failedState).toEqual({
        versions: [
          { number: 1, status: "Published" },
          { number: 2, status: "Superseded" },
        ],
        install: { versionId: current.id },
      });
      expect(rerun).toMatchObject({ status: 200, body: { number: 2, status: "published" } });
      expect(rerunState).toEqual({
        versions: [
          { number: 1, status: "Superseded" },
          { number: 2, status: "Published" },
        ],
        install: { versionId: rerun.body.id },
      });
      expect(afterRerun.map(({ event, properties }) => [event, properties])).toEqual([
        [
          "app_hosted_deployed",
          expect.objectContaining({
            version_id: rerun.body.id,
            created_via: "github_action",
            $insert_id: `app-hosted-deployed-${rerun.body.id}-production`,
          }),
        ],
        [
          "app_version_published",
          expect.objectContaining({
            version_id: rerun.body.id,
            created_via: "github_action",
            access_widened: false,
            $insert_id: `app-version-published-${rerun.body.id}`,
          }),
        ],
      ]);
    }).pipe(Effect.provide(deployTestLayer(scripts, flakyCloudflare(scripts, outage))));
  });

  it.scopedLive("leaves workspace installs awaiting reconsent when a deploy widens access", () => {
    const scripts: Array<PutAppScriptOptions> = [];

    return Effect.gen(function* () {
      const db = yield* PrismaService;
      const client = yield* makeClient;
      const app = yield* seedHostedApp();
      const current = yield* seedHostedVersion({ appId: app.id, number: 1, status: "Published" });
      const install = yield* seedRegistryInstall({
        appId: app.id,
        versionId: current.id,
        kind: "Workspace",
        scopes: ["replies:write"],
      });

      yield* seedGithubTrust({ appId: app.id });

      const token = yield* client.exchange(app.id);
      const widened = yield* client.upload({
        appId: app.id,
        token,
        target: "production",
        manifest: { egressHosts: ["api.vercel.com", "api.github.com"] },
      });
      const kept = yield* db.appInstall.findUniqueOrThrow({
        where: { id: install.id },
        select: { versionId: true, status: true },
      });

      expect(widened).toMatchObject({ status: 200, body: { reconsentRequired: true } });
      expect(kept).toEqual({ versionId: current.id, status: "AwaitingReconsent" });
      expect(scripts).toHaveLength(1);
    }).pipe(Effect.provide(deployTestLayer(scripts)));
  });

  it.scopedLive("deploys pull request previews without touching workspace installs", () => {
    const scripts: Array<PutAppScriptOptions> = [];

    return Effect.gen(function* () {
      const db = yield* PrismaService;
      const client = yield* makeClient;
      const app = yield* seedHostedApp();
      const current = yield* seedHostedVersion({ appId: app.id, number: 1, status: "Published" });
      const install = yield* seedRegistryInstall({
        appId: app.id,
        versionId: current.id,
        kind: "Workspace",
        scopes: ["replies:write"],
      });

      yield* seedGithubTrust({ appId: app.id, ref: "refs/heads/main" });

      const token = yield* client.exchange(app.id, pullRequestClaims);
      const preview = yield* client.upload({ appId: app.id, token, target: "preview" });
      const refused = yield* client.upload({ appId: app.id, token, target: "production" });
      const untouched = yield* db.appInstall.findUniqueOrThrow({
        where: { id: install.id },
        select: { versionId: true },
      });
      const events = yield* hostedEvents;

      expect(preview).toMatchObject({
        status: 200,
        body: { status: "preview", target: "preview", bundleSha: BUNDLE_SHA },
      });
      expect(refused).toMatchObject({
        status: 403,
        body: { _tag: "ReintersectAppDeployTargetForbiddenError" },
      });
      expect(untouched.versionId).toBe(current.id);
      expect(scripts).toEqual([]);
      expect(events.map(({ properties }) => properties)).toEqual([
        expect.objectContaining({ version_id: preview.body.id, target: "preview" }),
      ]);
    }).pipe(Effect.provide(deployTestLayer(scripts)));
  });

  it.scopedLive("refuses missing required env and bundles for self-hosted apps", () =>
    Effect.gen(function* () {
      const client = yield* makeClient;
      const hosted = yield* seedHostedApp();
      const selfHosted = yield* seedRegistryApp();

      yield* seedGithubTrust({ appId: hosted.id });
      yield* seedGithubTrust({ appId: selfHosted.id });

      const hostedToken = yield* client.exchange(hosted.id);
      const selfHostedToken = yield* client.exchange(selfHosted.id);
      const missingEnv = yield* client.upload({
        appId: hosted.id,
        token: hostedToken,
        target: "production",
        manifest: { env: [{ key: "VERCEL_TOKEN", secret: true, required: true }] },
      });
      const previewEnv = yield* client.upload({
        appId: hosted.id,
        token: hostedToken,
        target: "preview",
        manifest: { env: [{ key: "TEAM", secret: false, required: true }] },
      });
      const bundled = yield* client.upload({
        appId: selfHosted.id,
        token: selfHostedToken,
        target: "production",
        manifest: { slug: "acme-deploys" },
      });

      expect(missingEnv).toMatchObject({
        status: 422,
        body: {
          _tag: "ReintersectAppManifestInvalidError",
          reason: "env-missing",
          message: 'Set "VERCEL_TOKEN" for Production before deploying',
        },
      });
      expect(previewEnv).toMatchObject({ status: 200, body: { status: "preview" } });
      expect(bundled).toMatchObject({
        status: 422,
        body: { _tag: "ReintersectAppManifestInvalidError", reason: "hosting-mismatch" },
      });
    }).pipe(Effect.provide(deployTestLayer([]))),
  );
});

describe("app env HTTP endpoints", () => {
  it.scopedLive("manages env keys per target without ever returning values", () => {
    const scripts: Array<PutAppScriptOptions> = [];

    return Effect.gen(function* () {
      const client = yield* makeClient;
      const app = yield* seedHostedApp();
      const other = yield* seedRegistryApp();

      yield* seedHostedVersion({ appId: app.id, number: 1, status: "Published" });
      yield* seedGithubTrust({ appId: app.id, ref: "refs/heads/main" });
      yield* seedGithubTrust({ appId: other.id });

      const branchToken = yield* client.exchange(app.id);
      const pullRequestToken = yield* client.exchange(app.id, pullRequestClaims);
      const otherToken = yield* client.exchange(other.id);
      const production = yield* client.setEnv({
        appId: app.id,
        token: branchToken,
        target: "production",
        key: "API_TOKEN",
        value: "tok_live",
        secret: true,
      });
      const preview = yield* client.setEnv({
        appId: app.id,
        token: pullRequestToken,
        target: "preview",
        key: "REGION",
        value: "eu-west-1",
        secret: false,
      });
      const forbidden = yield* client.setEnv({
        appId: app.id,
        token: pullRequestToken,
        target: "production",
        key: "API_TOKEN",
        value: "tok_pr",
        secret: true,
      });
      const listed = yield* client.listEnv(app.id, branchToken);
      const productionOnly = yield* client.listEnv(app.id, pullRequestToken, "?target=production");
      const hidden = yield* client.listEnv(app.id, otherToken);
      const keptByPullRequest = yield* client.removeEnv(
        app.id,
        pullRequestToken,
        "production/API_TOKEN",
      );
      const removed = yield* client.removeEnv(app.id, branchToken, "production/API_TOKEN");
      const missing = yield* client.removeEnv(app.id, branchToken, "production/API_TOKEN");

      expect(production).toMatchObject({
        status: 200,
        body: { key: "API_TOKEN", target: "production", secret: true, runtimeWarning: null },
      });
      expect(preview).toMatchObject({
        status: 200,
        body: { key: "REGION", target: "preview", secret: false, runtimeWarning: null },
      });
      expect(forbidden).toMatchObject({
        status: 403,
        body: { _tag: "ReintersectAppDeployTargetForbiddenError" },
      });
      expect(listed.status).toBe(200);
      expect(listed.body.items).toEqual([
        { key: "REGION", target: "preview", secret: false, updatedAt: expect.any(String) },
        { key: "TEAM", target: "preview", secret: true, updatedAt: expect.any(String) },
        { key: "API_TOKEN", target: "production", secret: true, updatedAt: expect.any(String) },
      ]);
      expect(productionOnly.body.items).toEqual([
        expect.objectContaining({ key: "API_TOKEN", target: "production" }),
      ]);
      expect(hidden).toMatchObject({ status: 404, body: { _tag: "ReintersectAppNotFoundError" } });
      expect(keptByPullRequest).toMatchObject({ status: 403 });
      expect(removed).toMatchObject({
        status: 200,
        body: { key: "API_TOKEN", target: "production", runtimeWarning: null },
      });
      expect(missing).toMatchObject({
        status: 404,
        body: { _tag: "ReintersectAppEnvVarNotFoundError", key: "API_TOKEN" },
      });
      expect(scripts.map(({ script }) => script)).toEqual([`app_${app.id}_v1`, `app_${app.id}_v1`]);
    }).pipe(Effect.provide(deployTestLayer(scripts)));
  });
});
