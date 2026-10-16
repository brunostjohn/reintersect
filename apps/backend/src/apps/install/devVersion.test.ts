import { Headers } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { backendUrl } from "@reintersect/effect/utils";
import { Effect, Exit, Option } from "effect";
import { vi } from "vitest";
import { ADMIN, actingAs, OWNER, seedRegistryInstall } from "#apps/registry/testFixtures";
import { issueEgressCredentials } from "#apps/runtime/egressCredentials";
import { AppInstallNotFoundError, AppInstallVersionUnavailableError } from "./errors";
import { AppInstallsRPCLive } from "./handlers";
import { AppInstallsRPC } from "./rpc";
import { InstallTestLayer, seedAppVersion, seedInstallableApp } from "./testFixtures";

vi.mock("#apps/registry/flag", () => ({
  integrationsEnabled: () => Effect.succeed(true),
}));

type Actor = typeof OWNER;

const switchHandler = AppInstallsRPC.accessHandler("SwitchDevInstallVersion").pipe(
  Effect.provide(AppInstallsRPCLive),
);

const switchAs = (actor: Actor, installId: string, versionId: string) =>
  Effect.flatMap(switchHandler.pipe(Effect.provide(actingAs(actor))), (switchVersion) =>
    switchVersion({ installId, versionId }, Headers.empty),
  );

const installVersionOf = (id: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.appInstall.findUniqueOrThrow({ where: { id }, select: { versionId: true, scopes: true } }),
  );

const seedPullRequestPreview = Effect.gen(function* () {
  const db = yield* PrismaService;

  const { app, version: published } = yield* seedInstallableApp();

  yield* db.app.update({ where: { id: app.id }, data: { hosting: "Hosted" } });

  const pullRequest = yield* seedAppVersion({
    appId: app.id,
    number: 2,
    status: "Preview",
    manifest: { scopes: ["replies:write", "blocks:write"] },
    createdByMemberId: null,
  });
  const devInstall = (memberId: string) =>
    seedRegistryInstall({
      appId: app.id,
      versionId: published.id,
      kind: "DevMember",
      scopes: ["replies:write"],
      memberId,
    });

  return {
    app,
    published,
    pullRequest,
    ownerDev: yield* devInstall(OWNER.memberId),
    teammateDev: yield* devInstall(ADMIN.memberId),
  };
});

describe("SwitchDevInstallVersion", () => {
  it.effect("runs a pull request preview on the member's own dev install when they pick it", () =>
    Effect.gen(function* () {
      const { app, pullRequest, ownerDev, teammateDev, published } = yield* seedPullRequestPreview;
      const tokenFor = (installId: string) =>
        issueEgressCredentials({
          installId,
          appId: app.id,
          versionId: pullRequest.id,
          host: new URL(backendUrl).hostname,
        }).pipe(Effect.map(Option.exists(({ headers }) => "authorization" in headers)));

      const before = yield* tokenFor(ownerDev.id);
      const switched = yield* switchAs(OWNER, ownerDev.id, pullRequest.id);

      expect(before).toBe(false);
      expect(switched).toStrictEqual({
        installId: ownerDev.id,
        status: "active",
        versionNumber: 2,
        scopes: ["replies:write", "blocks:write"],
      });
      expect(yield* installVersionOf(ownerDev.id)).toStrictEqual({
        versionId: pullRequest.id,
        scopes: ["replies:write", "blocks:write"],
      });
      expect(yield* tokenFor(ownerDev.id)).toBe(true);
      expect((yield* installVersionOf(teammateDev.id)).versionId).toBe(published.id);
      expect(yield* tokenFor(teammateDev.id)).toBe(false);
    }).pipe(Effect.provide(InstallTestLayer)),
  );

  it.effect("refuses other members' dev installs and versions a dev install can't run", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { app, pullRequest, ownerDev } = yield* seedPullRequestPreview;
      const superseded = yield* seedAppVersion({
        appId: app.id,
        number: 3,
        status: "Superseded",
        manifest: {},
      });
      const { version: foreign } = yield* seedInstallableApp({ slug: "other-app" });

      const teammate = yield* Effect.exit(switchAs(ADMIN, ownerDev.id, pullRequest.id));
      const stale = yield* Effect.exit(switchAs(OWNER, ownerDev.id, superseded.id));
      const elsewhere = yield* Effect.exit(switchAs(OWNER, ownerDev.id, foreign.id));

      const install = yield* db.appInstall.findUniqueOrThrow({ where: { id: ownerDev.id } });

      expect(teammate).toStrictEqual(
        Exit.fail(new AppInstallNotFoundError({ installId: ownerDev.id })),
      );
      expect(stale).toStrictEqual(
        Exit.fail(new AppInstallVersionUnavailableError({ versionId: superseded.id })),
      );
      expect(elsewhere).toStrictEqual(
        Exit.fail(new AppInstallVersionUnavailableError({ versionId: foreign.id })),
      );
      expect(install.versionId).not.toBe(pullRequest.id);
    }).pipe(Effect.provide(InstallTestLayer)),
  );
});
