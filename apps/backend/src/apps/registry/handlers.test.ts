import type {
  CloudflareAppsClient,
  DeleteAppScriptsOptions,
  PutAppScriptOptions,
} from "@reintersect/effect/services";
import { Headers } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { ReintersectAppManifestSchema } from "@reintersect/api/apps";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import { PrismaService, REINTERSECT_ORG_ID, SANDBOX_ORG_ID } from "@reintersect/database";
import { AppRuntime, hashAppClientSecret } from "@reintersect/effect/services";
import { AppSecretsEncryptionTestLayer, PosthogTest } from "@reintersect/effect/test";
import { Array, Effect, Exit, Layer, Option, Redacted, Schema } from "effect";
import { vi } from "vitest";
import {
  recordingCloudflare,
  seedHostedApp,
  seedHostedVersion,
  UnavailableCloudflareLayer,
} from "#apps/runtime/testFixtures";
import { UnauthorizedError } from "#errors/index";
import { seedAppMcpConnector } from "#mcpConnectors/testFixtures";
import {
  AppArchivedError,
  AppDomainNotAllowedError,
  AppEnvVarNotFoundError,
  AppFieldManagedByManifestError,
  AppGithubRepositoryNotFoundError,
  AppGithubRepositoryUnverifiedError,
  AppMcpHostUnverifiedError,
  AppSlugUnavailableError,
  AppsDisabledError,
} from "./errors";
import { AppsRPCLive } from "./handlers";
import { AppsRPC } from "./rpc";
import {
  ADMIN,
  actingAs,
  MEMBER,
  OWNER,
  RegistryRpcServicesTestLayer,
  RegistryTestLayer,
  seedRegistryInstall,
  testManifest,
  VERIFIED_TXT,
} from "./testFixtures";

const flagState = vi.hoisted(() => ({ enabled: true }));

vi.mock("./flag", () => ({
  integrationsEnabled: () => Effect.succeed(flagState.enabled),
}));

const githubState = vi.hoisted(() => ({
  defaultBranch: "main",
  repositories: {
    "acme/deploys": { repositoryId: "4242", repository: "Acme/deploys", source: "workspace" },
    "outside/tool": { repositoryId: "5151", repository: "Outside/tool", source: "public" },
  } as Readonly<
    Record<
      string,
      { repositoryId: string; repository: string; source: "workspace" | "public" } | undefined
    >
  >,
}));

vi.mock("./githubRepository", () => ({
  resolveGithubRepository: ({ repository }: { readonly repository: string }) =>
    Effect.succeed(
      Option.map(Option.fromNullable(githubState.repositories[repository]), (found) => ({
        ...found,
        defaultBranch: githubState.defaultBranch,
      })),
    ),
}));

const runtimeLayer = (cloudflare: Layer.Layer<CloudflareAppsClient>) =>
  AppRuntime.DefaultWithoutDependencies.pipe(
    Layer.provide(Layer.merge(cloudflare, AppSecretsEncryptionTestLayer)),
    Layer.provideMerge(Layer.merge(RegistryTestLayer, RegistryRpcServicesTestLayer)),
  );

const HandlersTestLayer = runtimeLayer(recordingCloudflare([]));

const createApp = AppsRPC.accessHandler("CreateApp").pipe(Effect.provide(AppsRPCLive));
const updateApp = AppsRPC.accessHandler("UpdateApp").pipe(Effect.provide(AppsRPCLive));
const listApps = AppsRPC.accessHandler("ListApps").pipe(Effect.provide(AppsRPCLive));
const archiveApp = AppsRPC.accessHandler("ArchiveApp").pipe(Effect.provide(AppsRPCLive));
const setEnvVar = AppsRPC.accessHandler("SetAppEnvVar").pipe(Effect.provide(AppsRPCLive));
const listEnvVars = AppsRPC.accessHandler("ListAppEnvVars").pipe(Effect.provide(AppsRPCLive));
const deleteEnvVar = AppsRPC.accessHandler("DeleteAppEnvVar").pipe(Effect.provide(AppsRPCLive));
const addDomain = AppsRPC.accessHandler("AddAppDomain").pipe(Effect.provide(AppsRPCLive));
const verifyDomain = AppsRPC.accessHandler("VerifyAppDomain").pipe(Effect.provide(AppsRPCLive));
const rotateSigning = AppsRPC.accessHandler("RotateAppSigningSecret").pipe(
  Effect.provide(AppsRPCLive),
);
const rotateClient = AppsRPC.accessHandler("RotateAppClientSecret").pipe(
  Effect.provide(AppsRPCLive),
);
const addTrust = AppsRPC.accessHandler("AddAppGithubTrust").pipe(Effect.provide(AppsRPCLive));
const setRedirects = AppsRPC.accessHandler("SetAppRedirectUris").pipe(Effect.provide(AppsRPCLive));

const newApp = { name: "Acme Deploys", slug: "acme-deploys", hosting: "self" as const };

const seedPublishedVersion = (options: {
  readonly appId: string;
  readonly manifest: Parameters<typeof testManifest>[0];
}) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const manifest = yield* Schema.encode(ReintersectAppManifestSchema)(
      testManifest(options.manifest),
    );

    return yield* db.appVersion.create({
      data: {
        appId: options.appId,
        number: 1,
        manifest,
        manifestHash: "hash",
        accessDigest: "digest",
        status: "Published",
        createdVia: "Member",
      },
      select: { id: true },
    });
  });

describe("AppsRPC CreateApp", () => {
  it.effect("returns one-time secrets, stores only sealed copies and captures app_created", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const create = yield* createApp.pipe(Effect.provide(actingAs(MEMBER)));
      const created = yield* create(
        { ...newApp, endpointUrl: "https://acme.example.com/reintersect" },
        Headers.empty,
      );
      const stored = yield* db.appSecret.findUniqueOrThrow({ where: { appId: created.app.id } });
      const events = yield* posthog.getCapturedEvents;

      expect(created.app).toMatchObject({
        slug: "acme-deploys",
        hosting: "self",
        distribution: "private",
        ownerMemberId: MEMBER.memberId,
        endpointUrl: "https://acme.example.com/reintersect",
      });
      expect(created.app.clientId).toMatch(/^rac_/);
      expect(Redacted.value(created.signingSecret)).toMatch(/^whsec_/);
      expect(stored.clientSecretHash).toBe(hashAppClientSecret(created.clientSecret));
      expect(stored.signingKeyEnvelope).not.toContain(Redacted.value(created.signingSecret));
      expect(events).toContainEqual(
        expect.objectContaining({
          event: "app_created",
          distinctId: MEMBER.userId,
          properties: expect.objectContaining({
            app_id: created.app.id,
            hosting: "self",
            distribution: "private",
            created_via: "dashboard",
          }),
        }),
      );
    }).pipe(Effect.provide(HandlersTestLayer)),
  );

  it.effect("still creates the app when analytics capture fails", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const create = yield* createApp.pipe(Effect.provide(actingAs(MEMBER)));

      yield* posthog.failCaptures;

      const created = yield* create(newApp, Headers.empty);

      expect(yield* db.app.count({ where: { id: created.app.id } })).toBe(1);
    }).pipe(Effect.provide(HandlersTestLayer)),
  );

  it.effect("refuses reserved slugs and slugs another app already holds", () =>
    Effect.gen(function* () {
      const create = yield* createApp.pipe(Effect.provide(actingAs(MEMBER)));

      const reserved = yield* Effect.forEach(["dispatch", "login", "reintersect-support"], (slug) =>
        Effect.exit(create({ ...newApp, slug }, Headers.empty)),
      );
      yield* create(newApp, Headers.empty);
      const taken = yield* Effect.exit(create(newApp, Headers.empty));

      expect(reserved).toStrictEqual([
        Exit.fail(new AppSlugUnavailableError({ slug: "dispatch", reason: "reserved" })),
        Exit.fail(new AppSlugUnavailableError({ slug: "login", reason: "reserved" })),
        Exit.fail(new AppSlugUnavailableError({ slug: "reintersect-support", reason: "reserved" })),
      ]);
      expect(taken).toStrictEqual(
        Exit.fail(new AppSlugUnavailableError({ slug: "acme-deploys", reason: "taken" })),
      );
    }).pipe(Effect.provide(HandlersTestLayer)),
  );

  it.effect("is unavailable while the integrations flag is off", () =>
    Effect.gen(function* () {
      const list = yield* listApps.pipe(Effect.provide(actingAs(OWNER)));

      flagState.enabled = false;

      const result = yield* Effect.exit(list(undefined, Headers.empty));

      expect(result).toStrictEqual(Exit.fail(new AppsDisabledError()));
    }).pipe(
      Effect.ensuring(
        Effect.sync(() => {
          flagState.enabled = true;
        }),
      ),
      Effect.provide(HandlersTestLayer),
    ),
  );
});

describe("AppsRPC app management", () => {
  it.effect("lets the owner and workspace admins manage an app but not other members", () =>
    Effect.gen(function* () {
      const create = yield* createApp.pipe(Effect.provide(actingAs(ADMIN)));
      const { app } = yield* create(newApp, Headers.empty);

      const memberUpdate = yield* updateApp.pipe(Effect.provide(actingAs(MEMBER)));
      const ownerUpdate = yield* updateApp.pipe(Effect.provide(actingAs(OWNER)));
      const memberList = yield* listApps.pipe(Effect.provide(actingAs(MEMBER)));

      const refused = yield* Effect.exit(
        memberUpdate({ appId: app.id, distribution: "link" }, Headers.empty),
      );
      const shared = yield* ownerUpdate(
        { appId: app.id, name: app.name, distribution: "link" },
        Headers.empty,
      );

      yield* seedPublishedVersion({ appId: app.id, manifest: {} });

      const renamed = yield* Effect.exit(
        ownerUpdate({ appId: app.id, name: "Renamed", description: "New" }, Headers.empty),
      );
      const visibleToMember = yield* memberList(undefined, Headers.empty);

      expect(refused).toStrictEqual(
        Exit.fail(
          new UnauthorizedError({
            message: "Only the app owner and workspace admins can manage this app",
          }),
        ),
      );
      expect(shared).toMatchObject({ name: "Acme Deploys", distribution: "link" });
      expect(renamed).toStrictEqual(
        Exit.fail(
          new AppFieldManagedByManifestError({ appId: app.id, fields: ["name", "description"] }),
        ),
      );
      expect(visibleToMember).toStrictEqual([]);
    }).pipe(Effect.provide(HandlersTestLayer)),
  );

  it.effect("lets an app edit its manifest-owned fields until its first version exists", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const create = yield* createApp.pipe(Effect.provide(actingAs(OWNER)));
      const update = yield* updateApp.pipe(Effect.provide(actingAs(OWNER)));
      const { app } = yield* create(newApp, Headers.empty);

      const edited = yield* update(
        {
          appId: app.id,
          name: "Acme Releases",
          description: "Ships releases",
          endpointUrl: "https://releases.acme.example.com/reintersect",
        },
        Headers.empty,
      );

      yield* db.appVersion.create({
        data: {
          appId: app.id,
          number: 1,
          manifest: {},
          manifestHash: "hash",
          accessDigest: "digest",
          status: "Preview",
          createdVia: "Member",
        },
      });

      const unchanged = yield* update({ appId: app.id, name: "Acme Releases" }, Headers.empty);
      const blocked = yield* Effect.exit(
        update({ appId: app.id, name: "Acme Deploys", endpointUrl: null }, Headers.empty),
      );
      const stored = yield* db.app.findUniqueOrThrow({
        where: { id: app.id },
        select: { name: true, description: true, endpointUrl: true },
      });

      expect(edited).toMatchObject({
        name: "Acme Releases",
        description: "Ships releases",
        endpointUrl: "https://releases.acme.example.com/reintersect",
      });
      expect(unchanged.name).toBe("Acme Releases");
      expect(blocked).toStrictEqual(
        Exit.fail(
          new AppFieldManagedByManifestError({ appId: app.id, fields: ["name", "endpointUrl"] }),
        ),
      );
      expect(stored).toStrictEqual({
        name: "Acme Releases",
        description: "Ships releases",
        endpointUrl: "https://releases.acme.example.com/reintersect",
      });
    }).pipe(Effect.provide(HandlersTestLayer)),
  );

  it.effect("revokes other workspaces' installs when a link app goes private", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const jobs = yield* BackgroundJobsTest;

      const create = yield* createApp.pipe(Effect.provide(actingAs(OWNER)));
      const update = yield* updateApp.pipe(Effect.provide(actingAs(OWNER)));
      const { app } = yield* create({ ...newApp, distribution: "link" }, Headers.empty);
      const version = yield* seedPublishedVersion({ appId: app.id, manifest: {} });
      const own = yield* seedRegistryInstall({
        appId: app.id,
        versionId: version.id,
        kind: "Workspace",
        scopes: ["replies:write"],
      });
      const foreign = yield* db.appInstall.create({
        data: {
          appId: app.id,
          versionId: version.id,
          kind: "Workspace",
          organizationId: SANDBOX_ORG_ID,
          scopes: ["replies:write"],
        },
        select: { id: true },
      });
      const ownConnector = yield* seedAppMcpConnector({
        appId: app.id,
        organizationId: REINTERSECT_ORG_ID,
      });

      yield* seedAppMcpConnector({ appId: app.id, organizationId: SANDBOX_ORG_ID });

      const updated = yield* update({ appId: app.id, distribution: "private" }, Headers.empty);
      const installs = yield* db.appInstall.findMany({
        where: { appId: app.id },
        select: { id: true, status: true, revokedAt: true },
      });
      const connectors = yield* db.mcpConnector.findMany({
        where: { appId: app.id },
        select: { id: true },
      });
      const cleanups = (yield* jobs.getScheduledJobs).filter(
        ({ jobId }) => jobId === "remove-app-install-objects-from-meilisearch",
      );

      expect(updated.distribution).toBe("private");
      expect(installs).toEqual(
        expect.arrayContaining([
          { id: own.id, status: "Active", revokedAt: null },
          { id: foreign.id, status: "Revoked", revokedAt: expect.any(Date) },
        ]),
      );
      expect(cleanups).toEqual([
        expect.objectContaining({ payload: { installIds: [foreign.id] } }),
      ]);
      expect(connectors).toStrictEqual([ownConnector]);
    }).pipe(Effect.provide(HandlersTestLayer)),
  );

  it.effect("keeps an app private while its published MCP server host is unverified", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const create = yield* createApp.pipe(Effect.provide(actingAs(OWNER)));
      const update = yield* updateApp.pipe(Effect.provide(actingAs(OWNER)));
      const { app } = yield* create(newApp, Headers.empty);

      yield* seedPublishedVersion({
        appId: app.id,
        manifest: { mcp: { url: "https://mcp.acme.example/mcp", auth: "none" } },
      });

      const refused = yield* Effect.exit(
        update({ appId: app.id, distribution: "link" }, Headers.empty),
      );
      const stillPrivate = yield* db.app.findUniqueOrThrow({
        where: { id: app.id },
        select: { distribution: true },
      });

      yield* db.appDomain.create({
        data: {
          appId: app.id,
          domain: "acme.example",
          method: "DnsTxt",
          token: "t",
          verifiedAt: new Date(),
        },
      });

      const shared = yield* update({ appId: app.id, distribution: "link" }, Headers.empty);

      expect(refused).toStrictEqual(Exit.fail(new AppMcpHostUnverifiedError({ appId: app.id })));
      expect(stillPrivate.distribution).toBe("Private");
      expect(shared.distribution).toBe("link");
    }).pipe(Effect.provide(HandlersTestLayer)),
  );

  it.effect("archives an app, suspends its live installs and refuses later changes", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const create = yield* createApp.pipe(Effect.provide(actingAs(OWNER)));
      const archive = yield* archiveApp.pipe(Effect.provide(actingAs(OWNER)));
      const update = yield* updateApp.pipe(Effect.provide(actingAs(OWNER)));
      const { app } = yield* create(newApp, Headers.empty);
      const version = yield* db.appVersion.create({
        data: {
          appId: app.id,
          number: 1,
          manifest: {},
          manifestHash: "hash",
          accessDigest: "digest",
          status: "Published",
          createdVia: "Member",
        },
      });
      const install = yield* seedRegistryInstall({
        appId: app.id,
        versionId: version.id,
        kind: "Workspace",
        scopes: ["replies:write"],
      });

      const connector = yield* seedAppMcpConnector({
        appId: app.id,
        organizationId: REINTERSECT_ORG_ID,
      });

      const archived = yield* archive({ appId: app.id }, Headers.empty);
      const later = yield* Effect.exit(
        update({ appId: app.id, distribution: "link" }, Headers.empty),
      );
      const suspended = yield* db.appInstall.findUniqueOrThrow({ where: { id: install.id } });
      const scheduled = yield* Effect.flatMap(BackgroundJobsTest, (jobs) => jobs.getScheduledJobs);
      const cleanups = scheduled.filter(
        ({ jobId }) => jobId === "remove-app-install-objects-from-meilisearch",
      );
      const toolSyncs = scheduled.filter(({ jobId }) => jobId === "sync-mcp-connector-tools");

      expect(archived.archivedAt).toBeInstanceOf(Date);
      expect(suspended.status).toBe("Suspended");
      expect(yield* db.mcpConnector.count({ where: { appId: app.id } })).toBe(0);
      expect(later).toStrictEqual(Exit.fail(new AppArchivedError({ appId: app.id })));
      expect(cleanups).toEqual([
        expect.objectContaining({ payload: { installIds: [install.id] } }),
      ]);
      expect(toolSyncs).toEqual([
        expect.objectContaining({ payload: { connectorId: connector.id } }),
      ]);
    }).pipe(Effect.provide(HandlersTestLayer)),
  );

  it.effect("rotates the client secret and keeps the previous signing key for a grace period", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const create = yield* createApp.pipe(Effect.provide(actingAs(OWNER)));
      const rotateSigningSecret = yield* rotateSigning.pipe(Effect.provide(actingAs(OWNER)));
      const rotateClientSecret = yield* rotateClient.pipe(Effect.provide(actingAs(OWNER)));
      const { app } = yield* create(newApp, Headers.empty);
      const before = yield* db.appSecret.findUniqueOrThrow({ where: { appId: app.id } });

      const signing = yield* rotateSigningSecret({ appId: app.id }, Headers.empty);
      const client = yield* rotateClientSecret({ appId: app.id }, Headers.empty);
      const after = yield* db.appSecret.findUniqueOrThrow({ where: { appId: app.id } });

      expect(after.previousSigningKeyEnvelope).toBe(before.signingKeyEnvelope);
      expect(after.previousSigningKeyExpiresAt).toStrictEqual(signing.previousExpiresAt);
      expect(after.signingKeyEnvelope).not.toBe(before.signingKeyEnvelope);
      expect(after.clientSecretHash).toBe(hashAppClientSecret(client.clientSecret));
      expect(client.clientId).toBe(app.clientId);
    }).pipe(Effect.provide(HandlersTestLayer)),
  );

  it.effect("saves each redirect URI once, loopback http included", () =>
    Effect.gen(function* () {
      const create = yield* createApp.pipe(Effect.provide(actingAs(OWNER)));
      const setRedirectUris = yield* setRedirects.pipe(Effect.provide(actingAs(OWNER)));
      const { app } = yield* create(newApp, Headers.empty);

      const saved = yield* setRedirectUris(
        {
          appId: app.id,
          redirectUris: [
            "https://acme.example.com/callback",
            "http://localhost:3000/callback",
            "https://acme.example.com/callback",
          ],
        },
        Headers.empty,
      );

      expect(saved.redirectUris).toStrictEqual([
        "https://acme.example.com/callback",
        "http://localhost:3000/callback",
      ]);
    }).pipe(Effect.provide(HandlersTestLayer)),
  );
});

describe("AppsRPC environment variables", () => {
  it.effect("reveals plain values, hides secrets and reports a missing key", () =>
    Effect.gen(function* () {
      const create = yield* createApp.pipe(Effect.provide(actingAs(OWNER)));
      const set = yield* setEnvVar.pipe(Effect.provide(actingAs(OWNER)));
      const list = yield* listEnvVars.pipe(Effect.provide(actingAs(OWNER)));
      const remove = yield* deleteEnvVar.pipe(Effect.provide(actingAs(OWNER)));
      const { app } = yield* create(newApp, Headers.empty);

      yield* set(
        {
          appId: app.id,
          environment: "production",
          key: "API_TOKEN",
          value: Redacted.make("tok_live"),
          secret: true,
        },
        Headers.empty,
      );
      yield* set(
        {
          appId: app.id,
          environment: "preview",
          key: "REGION",
          value: Redacted.make("eu-west-1"),
          secret: false,
        },
        Headers.empty,
      );
      const listed = yield* list({ appId: app.id }, Headers.empty);
      const missing = yield* Effect.exit(
        remove({ appId: app.id, environment: "preview", key: "API_TOKEN" }, Headers.empty),
      );

      expect(listed).toMatchObject([
        { environment: "preview", key: "REGION", secret: false, value: "eu-west-1" },
        { environment: "production", key: "API_TOKEN", secret: true, value: null },
      ]);
      expect(missing).toStrictEqual(Exit.fail(new AppEnvVarNotFoundError({ key: "API_TOKEN" })));
    }).pipe(Effect.provide(HandlersTestLayer)),
  );
});

describe("AppsRPC hosted runtime", () => {
  const productionTeam = (appId: string) => ({
    appId,
    environment: "production" as const,
    key: "TEAM",
    value: Redacted.make("launch"),
    secret: false,
  });

  it.effect("redeploys a hosted app after production env changes and signing rotations", () => {
    const scripts: Array<PutAppScriptOptions> = [];

    return Effect.gen(function* () {
      const create = yield* createApp.pipe(Effect.provide(actingAs(OWNER)));
      const set = yield* setEnvVar.pipe(Effect.provide(actingAs(OWNER)));
      const remove = yield* deleteEnvVar.pipe(Effect.provide(actingAs(OWNER)));
      const rotate = yield* rotateSigning.pipe(Effect.provide(actingAs(OWNER)));
      const app = yield* seedHostedApp();
      const selfHosted = yield* create(newApp, Headers.empty);

      yield* seedHostedVersion({ appId: app.id, number: 1, status: "Published" });

      yield* set({ ...productionTeam(app.id), environment: "preview" }, Headers.empty);
      yield* set(productionTeam(selfHosted.app.id), Headers.empty);
      const saved = yield* set(productionTeam(app.id), Headers.empty);
      yield* remove({ appId: app.id, environment: "production", key: "TEAM" }, Headers.empty);
      const rotated = yield* rotate({ appId: app.id }, Headers.empty);

      const bindingsOf = (index: number) =>
        scripts[index]?.bindings.map(({ name, value }) => [name, Redacted.value(value)]);

      expect(saved.runtimeWarning).toBeUndefined();
      expect(rotated.runtimeWarning).toBeUndefined();
      expect(scripts.map(({ script }) => script)).toEqual(
        Array.makeBy(3, () => `app_${app.id}_v1`),
      );
      expect(bindingsOf(0)).toContainEqual(["TEAM", "launch"]);
      expect(bindingsOf(1)).not.toContainEqual(["TEAM", "launch"]);
      expect(bindingsOf(2)).toContainEqual([
        "REINTERSECT_APP_SIGNING_SECRET",
        Redacted.value(rotated.signingSecret),
      ]);
    }).pipe(Effect.provide(runtimeLayer(recordingCloudflare(scripts))));
  });

  it.effect("tears down only a hosted app's scripts when it is archived", () => {
    const deletions: Array<DeleteAppScriptsOptions> = [];

    return Effect.gen(function* () {
      const create = yield* createApp.pipe(Effect.provide(actingAs(OWNER)));
      const archive = yield* archiveApp.pipe(Effect.provide(actingAs(OWNER)));
      const app = yield* seedHostedApp();
      const selfHosted = yield* create(newApp, Headers.empty);

      const archived = yield* archive({ appId: app.id }, Headers.empty);
      yield* archive({ appId: selfHosted.app.id }, Headers.empty);

      expect(archived.runtimeWarning).toBeUndefined();
      expect(deletions).toEqual([{ namespace: "apps-staging", tag: `app-${app.id}` }]);
    }).pipe(Effect.provide(runtimeLayer(recordingCloudflare([], deletions))));
  });

  it.effect("keeps registry changes and reports a warning when the runtime is unavailable", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const set = yield* setEnvVar.pipe(Effect.provide(actingAs(OWNER)));
      const rotate = yield* rotateSigning.pipe(Effect.provide(actingAs(OWNER)));
      const archive = yield* archiveApp.pipe(Effect.provide(actingAs(OWNER)));
      const app = yield* seedHostedApp();

      yield* seedHostedVersion({ appId: app.id, number: 1, status: "Published" });

      const saved = yield* set(productionTeam(app.id), Headers.empty);
      const rotated = yield* rotate({ appId: app.id }, Headers.empty);
      const archived = yield* archive({ appId: app.id }, Headers.empty);
      const stored = yield* db.appEnvVar.count({
        where: { appId: app.id, environment: "Production" },
      });

      expect([saved.runtimeWarning, rotated.runtimeWarning, archived.runtimeWarning]).toEqual([
        "RedeployFailed",
        "RedeployFailed",
        "TeardownFailed",
      ]);
      expect(stored).toBe(1);
      expect(archived.archivedAt).toBeInstanceOf(Date);
    }).pipe(Effect.provide(runtimeLayer(UnavailableCloudflareLayer))),
  );
});

describe("AppsRPC domains", () => {
  it.effect("refuses public suffixes and Reintersect domains, then verifies a TXT record", () =>
    Effect.gen(function* () {
      const jobs = yield* BackgroundJobsTest;
      const create = yield* createApp.pipe(Effect.provide(actingAs(OWNER)));
      const add = yield* addDomain.pipe(Effect.provide(actingAs(OWNER)));
      const verify = yield* verifyDomain.pipe(Effect.provide(actingAs(OWNER)));
      const { app } = yield* create(newApp, Headers.empty);

      const publicSuffix = yield* Effect.exit(
        add({ appId: app.id, domain: "github.io" }, Headers.empty),
      );
      const reserved = yield* Effect.exit(
        add({ appId: app.id, domain: "api.reintersect.com" }, Headers.empty),
      );
      const added = yield* add({ appId: app.id, domain: "acme.example.com" }, Headers.empty);
      const duplicate = yield* Effect.exit(
        add({ appId: app.id, domain: "acme.example.com" }, Headers.empty),
      );
      const pending = yield* verify({ appId: app.id, domainId: added.id }, Headers.empty);

      VERIFIED_TXT.set(added.challenge.name, [added.challenge.value]);

      const verified = yield* verify({ appId: app.id, domainId: added.id }, Headers.empty);
      const scheduled = yield* jobs.getScheduledJobs;

      expect(publicSuffix).toStrictEqual(
        Exit.fail(new AppDomainNotAllowedError({ domain: "github.io", reason: "public-suffix" })),
      );
      expect(reserved).toStrictEqual(
        Exit.fail(
          new AppDomainNotAllowedError({ domain: "api.reintersect.com", reason: "reserved" }),
        ),
      );
      expect(duplicate).toStrictEqual(
        Exit.fail(
          new AppDomainNotAllowedError({ domain: "acme.example.com", reason: "duplicate" }),
        ),
      );
      expect(added.challenge.name).toBe("_reintersect-challenge.acme.example.com");
      expect(pending.verifiedAt).toBeNull();
      expect(pending.lastCheckedAt).toBeInstanceOf(Date);
      expect(verified.verifiedAt).toBeInstanceOf(Date);
      expect(scheduled).toContainEqual(
        expect.objectContaining({
          jobId: "verify-app-domain",
          payload: { domainId: added.id },
        }),
      );
    }).pipe(
      Effect.ensuring(Effect.sync(() => VERIFIED_TXT.clear())),
      Effect.provide(HandlersTestLayer),
    ),
  );
});

const trustDefaultBranch = (id: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.appGithubTrust.findUniqueOrThrow({ where: { id }, select: { defaultBranch: true } }),
  ).pipe(Effect.map(({ defaultBranch }) => defaultBranch));

describe("AppsRPC GitHub trust", () => {
  it.effect("pins the repository id and default branch, and reports unknown repositories", () =>
    Effect.gen(function* () {
      const create = yield* createApp.pipe(Effect.provide(actingAs(OWNER)));
      const add = yield* addTrust.pipe(Effect.provide(actingAs(OWNER)));
      const { app } = yield* create(newApp, Headers.empty);

      const trust = yield* add(
        { appId: app.id, repository: "acme/deploys", ref: "refs/heads/main" },
        Headers.empty,
      );
      const created = yield* trustDefaultBranch(trust.id);

      githubState.defaultBranch = "trunk";

      const again = yield* add(
        { appId: app.id, repository: "acme/deploys", ref: "refs/heads/main" },
        Headers.empty,
      );
      const refreshed = yield* trustDefaultBranch(trust.id);
      const missing = yield* Effect.exit(
        add({ appId: app.id, repository: "acme/missing" }, Headers.empty),
      );
      const unconfirmed = yield* Effect.exit(
        add({ appId: app.id, repository: "outside/tool" }, Headers.empty),
      );
      const confirmed = yield* add(
        { appId: app.id, repository: "outside/tool", confirmPublic: true },
        Headers.empty,
      );

      expect(trust).toMatchObject({
        repository: "Acme/deploys",
        repositoryId: "4242",
        ref: "refs/heads/main",
        environment: null,
      });
      expect(created).toBe("main");
      expect(again.id).toBe(trust.id);
      expect(refreshed).toBe("trunk");
      expect(missing).toStrictEqual(
        Exit.fail(new AppGithubRepositoryNotFoundError({ repository: "acme/missing" })),
      );
      expect(unconfirmed).toStrictEqual(
        Exit.fail(new AppGithubRepositoryUnverifiedError({ repository: "Outside/tool" })),
      );
      expect(confirmed).toMatchObject({ repository: "Outside/tool", repositoryId: "5151" });
    }).pipe(
      Effect.ensuring(
        Effect.sync(() => {
          githubState.defaultBranch = "main";
        }),
      ),
      Effect.provide(HandlersTestLayer),
    ),
  );
});
