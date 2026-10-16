import type { ReintersectAppManifestEncoded } from "@reintersect/api/apps";
import { Headers } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import { BRUNO_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { Array, Effect } from "effect";
import { vi } from "vitest";
import { AppInstallsRPCLive } from "#apps/install/handlers";
import { AppInstallsRPC } from "#apps/install/rpc";
import { InstallTestLayer, installLink, seedInstallableApp } from "#apps/install/testFixtures";
import { publishAppVersion } from "#apps/registry/publish";
import { ADMIN, actingAs, MEMBER, OWNER, testManifest } from "#apps/registry/testFixtures";
import { APP_MCP_URL, MOVED_APP_MCP_URL } from "./testFixtures";

vi.mock("#apps/registry/flag", () => ({
  integrationsEnabled: () => Effect.succeed(true),
}));

const approveInstall = AppInstallsRPC.accessHandler("ApproveAppInstall").pipe(
  Effect.provide(AppInstallsRPCLive),
);
const approveReconsent = AppInstallsRPC.accessHandler("ApproveAppReconsent").pipe(
  Effect.provide(AppInstallsRPCLive),
);
const uninstall = AppInstallsRPC.accessHandler("UninstallApp").pipe(
  Effect.provide(AppInstallsRPCLive),
);

const OAUTH_MCP = { url: APP_MCP_URL, auth: "oauth" } as const;

const author = { kind: "member" as const, memberId: OWNER.memberId, userId: OWNER.userId };

const appConnectors = (appId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.mcpConnector.findMany({
      where: { appId },
      include: { connections: { select: { memberId: true } } },
    }),
  );

const onlyConnector = (appId: string) => Effect.flatMap(appConnectors(appId), Array.head);

const snapshotJobs = Effect.map(
  Effect.flatMap(BackgroundJobsTest, (jobs) => jobs.getScheduledJobs),
  (jobs) => jobs.filter(({ jobId }) => jobId === "mcp-tool-snapshot"),
);

const toolSyncPayloads = Effect.map(
  Effect.flatMap(BackgroundJobsTest, (jobs) => jobs.getScheduledJobs),
  (jobs) =>
    jobs.filter(({ jobId }) => jobId === "sync-mcp-connector-tools").map(({ payload }) => payload),
);

const installApp = (manifest: Partial<ReintersectAppManifestEncoded>) =>
  Effect.gen(function* () {
    const { app } = yield* seedInstallableApp({ manifest });
    const approve = yield* approveInstall.pipe(Effect.provide(actingAs(ADMIN)));
    const { installId } = yield* approve(
      { ...installLink(app.clientId), config: {} },
      Headers.empty,
    );

    return { app, installId };
  });

const connectMember = (connectorId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.mcpConnection.create({
      data: {
        connectorId,
        memberId: BRUNO_MEMBER_ID,
        secret: { create: { credentialEnvelope: "{}" } },
      },
    }),
  );

const publishedApp = (appId: string) => ({
  id: appId,
  slug: "acme-deploys",
  organizationId: REINTERSECT_ORG_ID,
  hosting: "SelfHosted" as const,
  ownerMemberId: OWNER.memberId,
});

describe("app-declared MCP connectors", () => {
  it.effect("creates an OAuth connector when a workspace install is approved", () =>
    Effect.gen(function* () {
      const { app } = yield* installApp({ mcp: OAUTH_MCP });

      const connectors = yield* appConnectors(app.id);
      const jobs = yield* snapshotJobs;

      expect(connectors).toEqual([
        expect.objectContaining({
          organizationId: REINTERSECT_ORG_ID,
          appId: app.id,
          slug: "acme-deploys",
          name: "Acme Deploys",
          url: APP_MCP_URL,
          resource: APP_MCP_URL,
          issuer: "https://auth.acme.example.com",
          registrationMode: "Dcr",
          scopesSupported: ["deploys"],
          status: "Active",
          createdByMemberId: ADMIN.memberId,
        }),
      ]);
      expect(jobs).toEqual([
        expect.objectContaining({
          payload: { connectorId: connectors[0]?.id, memberId: ADMIN.memberId },
        }),
      ]);
    }).pipe(Effect.provide(InstallTestLayer)),
  );

  it.effect("signs a reintersect-auth server without running OAuth discovery", () =>
    Effect.gen(function* () {
      const url = "https://tools.acme.example.com/mcp";
      const { app } = yield* installApp({ mcp: { url, auth: "reintersect" } });

      const connectors = yield* appConnectors(app.id);

      expect(connectors).toEqual([
        expect.objectContaining({
          url,
          resource: url,
          issuer: null,
          registrationMode: "ReintersectAuth",
          scopesSupported: [],
        }),
      ]);
    }).pipe(Effect.provide(InstallTestLayer)),
  );

  it.effect("still installs the app when its MCP server cannot be discovered", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { app, installId } = yield* installApp({
        mcp: { url: "https://offline.acme.example.com/mcp", auth: "oauth" },
      });

      const install = yield* db.appInstall.findUniqueOrThrow({ where: { id: installId } });
      const connectors = yield* appConnectors(app.id);

      expect(install.status).toBe("Active");
      expect(connectors).toEqual([]);
    }).pipe(Effect.provide(InstallTestLayer)),
  );

  it.effect("leaves dev installs without a workspace connector", () =>
    Effect.gen(function* () {
      const { app } = yield* seedInstallableApp({
        ownerMemberId: MEMBER.memberId,
        manifest: { mcp: OAUTH_MCP },
      });
      const approve = yield* approveInstall.pipe(Effect.provide(actingAs(MEMBER)));

      yield* approve({ ...installLink(app.clientId), kind: "dev", config: {} }, Headers.empty);

      expect(yield* appConnectors(app.id)).toEqual([]);
    }).pipe(Effect.provide(InstallTestLayer)),
  );

  it.effect("moves the connector once a version with a new MCP URL is reconsented", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { app, installId } = yield* installApp({ mcp: OAUTH_MCP });
      const connector = yield* onlyConnector(app.id);

      yield* connectMember(connector.id);
      yield* db.mcpConnector.update({
        where: { id: connector.id },
        data: { toolSnapshotAt: new Date(), allowlist: ["deploy"] },
      });
      yield* publishAppVersion({
        app: publishedApp(app.id),
        manifest: testManifest({ mcp: { url: MOVED_APP_MCP_URL, auth: "oauth" } }),
        target: "production",
        author,
      });

      const awaiting = yield* appConnectors(app.id);
      const consent = yield* approveReconsent.pipe(Effect.provide(actingAs(ADMIN)));

      yield* consent({ installId }, Headers.empty);

      const moved = yield* appConnectors(app.id);

      expect(awaiting).toEqual([expect.objectContaining({ url: APP_MCP_URL })]);
      expect(moved).toEqual([
        expect.objectContaining({
          id: connector.id,
          url: MOVED_APP_MCP_URL,
          resource: MOVED_APP_MCP_URL,
          registrationMode: "Cimd",
          scopesSupported: ["deploys", "logs"],
          toolSnapshot: [],
          toolSnapshotAt: null,
          allowlist: ["deploy"],
          connections: [],
        }),
      ]);
      expect((yield* snapshotJobs).length).toBe(2);
      expect(yield* toolSyncPayloads).toEqual([
        { connectorId: connector.id },
        { connectorId: connector.id },
      ]);
    }).pipe(Effect.provide(InstallTestLayer)),
  );

  it.effect("follows a published auth change and renames the server with the app", () =>
    Effect.gen(function* () {
      const { app } = yield* installApp({ mcp: OAUTH_MCP });
      const connector = yield* onlyConnector(app.id);

      yield* connectMember(connector.id);
      yield* publishAppVersion({
        app: publishedApp(app.id),
        manifest: testManifest({ name: "Acme Deploys Pro", mcp: OAUTH_MCP }),
        target: "production",
        author,
      });

      const renamed = yield* appConnectors(app.id);

      yield* publishAppVersion({
        app: publishedApp(app.id),
        manifest: testManifest({ mcp: { url: APP_MCP_URL, auth: "reintersect" } }),
        target: "production",
        author,
      });

      const signed = yield* appConnectors(app.id);

      expect(renamed).toEqual([
        expect.objectContaining({
          name: "Acme Deploys Pro",
          registrationMode: "Dcr",
          connections: [{ memberId: BRUNO_MEMBER_ID }],
        }),
      ]);
      expect(signed).toEqual([
        expect.objectContaining({
          id: connector.id,
          name: "Acme Deploys",
          registrationMode: "ReintersectAuth",
          issuer: null,
          connections: [],
        }),
      ]);
    }).pipe(Effect.provide(InstallTestLayer)),
  );

  it.effect("removes the connector when a published version drops its MCP server", () =>
    Effect.gen(function* () {
      const { app } = yield* installApp({ mcp: OAUTH_MCP });
      const connector = yield* onlyConnector(app.id);

      yield* publishAppVersion({
        app: publishedApp(app.id),
        manifest: testManifest(),
        target: "production",
        author,
      });

      expect(yield* appConnectors(app.id)).toEqual([]);
      expect(yield* toolSyncPayloads).toEqual([
        { connectorId: connector.id },
        { connectorId: connector.id },
      ]);
    }).pipe(Effect.provide(InstallTestLayer)),
  );

  it.effect("removes the connector and its member connections on uninstall", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { app, installId } = yield* installApp({ mcp: OAUTH_MCP });
      const connector = yield* onlyConnector(app.id);

      yield* connectMember(connector.id);

      const remove = yield* uninstall.pipe(Effect.provide(actingAs(ADMIN)));

      yield* remove({ installId }, Headers.empty);

      const connections = yield* db.mcpConnection.count({
        where: { connectorId: connector.id },
      });

      expect(yield* appConnectors(app.id)).toEqual([]);
      expect(connections).toBe(0);
      expect(yield* toolSyncPayloads).toEqual([
        { connectorId: connector.id },
        { connectorId: connector.id },
      ]);
    }).pipe(Effect.provide(InstallTestLayer)),
  );
});
