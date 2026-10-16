import type {
  ReintersectAppBlockTreeSchema,
  ReintersectAppInstallPrincipal,
} from "@reintersect/api/apps";
import { ReintersectAppManifestSchema } from "@reintersect/api/apps";
import { IntegrationReferenceBlocksLive } from "@reintersect/background-jobs";
import { TestLayer as BackgroundJobsTestLayer } from "@reintersect/background-jobs/test";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import {
  ConnectorResources,
  GithubReferences,
  GranolaReferences,
  LinearIssues,
} from "@reintersect/effect/services";
import { ReferenceProvidersTestLayer } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer, Schema } from "effect";
import { seedRegistryApp, seedRegistryInstall, testManifest } from "#apps/registry/testFixtures";

export const DEPLOY_URL = "https://deploys.example.com/acme/dpl_1";

export const DEPLOY_TREE: typeof ReintersectAppBlockTreeSchema.Type = {
  type: "uiBlock",
  attrs: { catalog: 1, summary: "Production deploy" },
  content: [{ type: "uiText", content: [{ type: "text", text: "Ready in production" }] }],
};

const dbLayer = createAllDbsLayer({ seed: true });

const unusedProviders = Layer.mergeAll(
  Layer.succeed(GithubReferences, {} as never),
  Layer.succeed(GranolaReferences, {} as never),
  Layer.succeed(LinearIssues, {} as never),
  ReferenceProvidersTestLayer,
);

export const ReferencesTestLayer = Layer.mergeAll(
  dbLayer,
  BackgroundJobsTestLayer,
  IntegrationReferenceBlocksLive,
  ConnectorResources.Default.pipe(Layer.provide(Layer.merge(dbLayer, unusedProviders))),
);

const DEPLOY_MANIFEST = testManifest({
  scopes: ["references:write"],
  references: [
    {
      kind: "deployment",
      title: "Deployment",
      patterns: [{ id: "deployment", pattern: "https://deploys.example.com/:team/:id" }],
      searchable: true,
      hasBlock: true,
    },
  ],
});

export const seedDeployApp = Effect.gen(function* () {
  const db = yield* PrismaService;

  const app = yield* seedRegistryApp();
  const version = yield* db.appVersion.create({
    data: {
      appId: app.id,
      number: 1,
      manifest: yield* Schema.encode(ReintersectAppManifestSchema)(DEPLOY_MANIFEST),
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
    kind: "Workspace",
    scopes: ["references:write"],
  });

  return {
    kind: "install",
    installId: install.id,
    appId: app.id,
    workspaceId: REINTERSECT_ORG_ID,
    scopes: ["references:write"],
  } satisfies ReintersectAppInstallPrincipal;
});

export const deployRef = (appId: string) => `integration:${appId}:deployment:dpl_1`;

export const seedDeployReference = Effect.fn("test.seedDeployReference")(function* (appId: string) {
  const db = yield* PrismaService;

  yield* db.connectorResource.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      provider: "Integration",
      externalRef: deployRef(appId),
      url: DEPLOY_URL,
      title: "Deploy dpl_1",
      description: "Building",
      state: "Building",
      details: {
        _tag: "integration",
        version: 3,
        access: "granted",
        status: { state: "running", label: "Building" },
      },
      syncedAt: new Date("2026-10-01T00:00:00.000Z"),
    },
  });
});
