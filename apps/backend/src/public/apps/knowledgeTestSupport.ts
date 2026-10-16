import type {
  ReintersectAppInstallPrincipal,
  ReintersectAppScopeSchema,
} from "@reintersect/api/apps";
import { RateLimiter } from "@effect/experimental";
import { HttpApi, HttpLayerRouter, HttpServer } from "@effect/platform";
import { ReintersectApiInvalidRequestError } from "@reintersect/api";
import {
  ReintersectAppManifestSchema,
  ReintersectAppMemoriesApi,
  ReintersectAppSearchObjectsApi,
} from "@reintersect/api/apps";
import { BackgroundJobsTestLayer } from "@reintersect/background-jobs/test";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { AppTokenIssuer } from "@reintersect/effect/services";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer, Schema } from "effect";
import { AppTokenIssuerTestLayer } from "#apps/install/testFixtures";
import { seedRegistryApp, seedRegistryInstall, testManifest } from "#apps/registry/testFixtures";
import { ReintersectAppInstallMiddlewareLive } from "#public/auth/appPrincipal";
import { ReintersectAppMemoriesApiLive } from "#routes/public/memories";
import { ReintersectAppSearchObjectsApiLive } from "#routes/public/searchObjects";

type AppScope = typeof ReintersectAppScopeSchema.Type;

const KnowledgeTestApi = HttpApi.make("ReintersectAppApi")
  .add(ReintersectAppSearchObjectsApi)
  .add(ReintersectAppMemoriesApi)
  .addError(ReintersectApiInvalidRequestError);

const KnowledgeRoutes = HttpLayerRouter.addHttpApi(KnowledgeTestApi).pipe(
  Layer.provide(Layer.mergeAll(ReintersectAppSearchObjectsApiLive, ReintersectAppMemoriesApiLive)),
  Layer.provide(ReintersectAppInstallMiddlewareLive.pipe(Layer.provide(AppTokenIssuerTestLayer))),
  Layer.provide(HttpServer.layerContext),
);

type RouteServices = Exclude<
  Layer.Layer.Context<typeof KnowledgeRoutes>,
  HttpLayerRouter.HttpRouter
>;

export const KnowledgeTestLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  BackgroundJobsTestLayer,
  RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
);

export const makeKnowledgeHandler = Effect.gen(function* () {
  const services = yield* Effect.context<RouteServices>();

  const { handler, dispose } = HttpLayerRouter.toWebHandler(
    KnowledgeRoutes.pipe(Layer.provide(Layer.succeedContext(services))),
    { disableLogger: true },
  );

  yield* Effect.addFinalizer(() => Effect.promise(dispose));

  return (method: string, path: string, token: string, body?: unknown) =>
    Effect.promise(async () => {
      const response = await handler(
        new Request(`http://backend.test${path}`, {
          method,
          headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
          body: body === undefined ? undefined : JSON.stringify(body),
        }),
      );
      const text = await response.text();

      return { status: response.status, body: text.length === 0 ? null : JSON.parse(text) };
    });
});

const KNOWLEDGE_MANIFEST = testManifest({
  scopes: ["search:write", "memories:write"],
  references: [
    {
      kind: "ticket",
      title: "Ticket",
      patterns: [{ id: "ticket", pattern: "https://tracker.example.com/tickets/:id" }],
      searchable: true,
      hasBlock: false,
    },
    {
      kind: "deployment",
      title: "Deployment",
      patterns: [{ id: "deployment", pattern: "https://deploys.example.com/:id" }],
      searchable: false,
      hasBlock: false,
    },
  ],
});

export interface SeedKnowledgeAppOptions {
  readonly scopes: ReadonlyArray<AppScope>;
  readonly kind?: "Workspace" | "DevMember";
  readonly slug?: string;
}

export const seedKnowledgeApp = Effect.fn("test.seedKnowledgeApp")(function* ({
  scopes,
  kind = "Workspace",
  slug,
}: SeedKnowledgeAppOptions) {
  const db = yield* PrismaService;

  const app = yield* seedRegistryApp({ slug });
  const version = yield* db.appVersion.create({
    data: {
      appId: app.id,
      number: 1,
      manifest: yield* Schema.encode(ReintersectAppManifestSchema)(KNOWLEDGE_MANIFEST),
      manifestHash: "manifest-hash",
      accessDigest: "access-digest",
      status: "Published",
      createdVia: "Member",
    },
    select: { id: true },
  });
  const install = yield* seedRegistryInstall({
    appId: app.id,
    versionId: version.id,
    kind,
    scopes,
  });
  const principal = {
    kind: "install",
    installId: install.id,
    appId: app.id,
    workspaceId: REINTERSECT_ORG_ID,
    scopes,
  } satisfies ReintersectAppInstallPrincipal;
  const { token } = yield* Effect.flatMap(AppTokenIssuer, (issuer) =>
    issuer.issueInstallToken(principal),
  ).pipe(Effect.provide(AppTokenIssuerTestLayer));

  return { principal, token };
});
