import { Headers } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService, SANDBOX_ORG_ID } from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test";
import { Effect, Exit } from "effect";
import { vi } from "vitest";
import { AppNotFoundError } from "#apps/registry/errors";
import { ADMIN, actingAs, MEMBER } from "#apps/registry/testFixtures";
import { AppInstallNotPermittedError, AppNotInstallableError } from "./errors";
import { AppInstallsRPCLive } from "./handlers";
import { AppInstallsRPC } from "./rpc";
import { InstallTestLayer, seedInstallableApp } from "./testFixtures";

vi.mock("#apps/registry/flag", () => ({
  integrationsEnabled: () => Effect.succeed(true),
}));

const requestDirect = AppInstallsRPC.accessHandler("GetAppDirectInstallRequest").pipe(
  Effect.provide(AppInstallsRPCLive),
);
const approveDirect = AppInstallsRPC.accessHandler("ApproveAppDirectInstall").pipe(
  Effect.provide(AppInstallsRPCLive),
);

describe("AppInstallsRPC direct install", () => {
  it.effect("describes the consent by app id and lets only workspace admins approve", () =>
    Effect.gen(function* () {
      const { app } = yield* seedInstallableApp({ ownerMemberId: MEMBER.memberId });

      const asMember = yield* requestDirect.pipe(Effect.provide(actingAs(MEMBER)));
      const asAdmin = yield* requestDirect.pipe(Effect.provide(actingAs(ADMIN)));
      const memberView = yield* asMember({ appId: app.id, kind: "workspace" }, Headers.empty);
      const adminView = yield* asAdmin({ appId: app.id, kind: "workspace" }, Headers.empty);

      expect(memberView).toMatchObject({ canApprove: false, devInstallAvailable: true });
      expect(adminView).toMatchObject({
        kind: "workspace",
        canApprove: true,
        existing: null,
        app: { id: app.id, sameWorkspace: true, distribution: "private" },
        version: { number: 1 },
      });
      expect(adminView).not.toHaveProperty("redirectOrigin");
    }).pipe(Effect.provide(InstallTestLayer)),
  );

  it.effect("answers not found for unknown and archived apps", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { app } = yield* seedInstallableApp();

      yield* db.app.update({ where: { id: app.id }, data: { archivedAt: new Date() } });

      const request = yield* requestDirect.pipe(Effect.provide(actingAs(ADMIN)));
      const unknown = yield* Effect.exit(
        request({ appId: "app_nobody", kind: "workspace" }, Headers.empty),
      );
      const archived = yield* Effect.exit(
        request({ appId: app.id, kind: "workspace" }, Headers.empty),
      );

      expect(unknown).toStrictEqual(Exit.fail(new AppNotFoundError({ appId: "app_nobody" })));
      expect(archived).toStrictEqual(Exit.fail(new AppNotFoundError({ appId: app.id })));
    }).pipe(Effect.provide(InstallTestLayer)),
  );

  it.effect("keeps other workspaces' apps and unpublished apps out", () =>
    Effect.gen(function* () {
      const { app: elsewhere } = yield* seedInstallableApp({
        slug: "sandbox-private",
        organizationId: SANDBOX_ORG_ID,
      });
      const { app: preview } = yield* seedInstallableApp({
        slug: "acme-preview",
        status: "Preview",
      });

      const approve = yield* approveDirect.pipe(Effect.provide(actingAs(ADMIN)));
      const privateExit = yield* Effect.exit(
        approve({ appId: elsewhere.id, kind: "workspace", config: {} }, Headers.empty),
      );
      const previewExit = yield* Effect.exit(
        approve({ appId: preview.id, kind: "workspace", config: {} }, Headers.empty),
      );

      expect(privateExit).toStrictEqual(
        Exit.fail(new AppNotInstallableError({ appId: elsewhere.id, reason: "link-only" })),
      );
      expect(previewExit).toStrictEqual(
        Exit.fail(new AppNotInstallableError({ appId: preview.id, reason: "unpublished" })),
      );
    }).pipe(Effect.provide(InstallTestLayer)),
  );

  it.effect("installs without an authorization code and captures app_installed", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const { app, version } = yield* seedInstallableApp({ ownerMemberId: MEMBER.memberId });

      const asMember = yield* approveDirect.pipe(Effect.provide(actingAs(MEMBER)));
      const asAdmin = yield* approveDirect.pipe(Effect.provide(actingAs(ADMIN)));
      const refused = yield* Effect.exit(
        asMember({ appId: app.id, kind: "workspace", config: {} }, Headers.empty),
      );
      const summary = yield* asAdmin(
        { appId: app.id, kind: "workspace", config: {} },
        Headers.empty,
      );
      const install = yield* db.appInstall.findUniqueOrThrow({ where: { id: summary.installId } });
      const codes = yield* db.appAuthorizationCode.count({ where: { appId: app.id } });
      const installed = (yield* posthog.getCapturedEvents).filter(
        ({ event }) => event === "app_installed",
      );

      expect(refused).toStrictEqual(
        Exit.fail(new AppInstallNotPermittedError({ kind: "workspace" })),
      );
      expect(summary).toMatchObject({ status: "active", versionNumber: 1 });
      expect(install).toMatchObject({
        kind: "Workspace",
        status: "Active",
        versionId: version.id,
        installedByMemberId: ADMIN.memberId,
      });
      expect(codes).toBe(0);
      expect(installed).toHaveLength(1);
      expect(installed[0]).toMatchObject({
        distinctId: ADMIN.userId,
        properties: expect.objectContaining({
          app_id: app.id,
          install_id: summary.installId,
          install_kind: "workspace",
          same_workspace: true,
        }),
      });
    }).pipe(Effect.provide(InstallTestLayer)),
  );
});
