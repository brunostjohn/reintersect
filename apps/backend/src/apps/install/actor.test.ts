import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { Effect } from "effect";
import { appInstallActor } from "./actor";
import { InstallTestLayer, seedInstallableApp } from "./testFixtures";

const seedInstall = Effect.gen(function* () {
  const db = yield* PrismaService;

  const { app, version } = yield* seedInstallableApp();
  const install = yield* db.appInstall.create({
    data: {
      appId: app.id,
      organizationId: REINTERSECT_ORG_ID,
      kind: "Workspace",
      versionId: version.id,
      installedByMemberId: BRUNO_MEMBER_ID,
    },
    select: { id: true },
  });

  return { appId: app.id, installId: install.id };
});

describe("appInstallActor", () => {
  it.effect("gives each install one app actor persona that follows the app name", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { appId, installId } = yield* seedInstall;
      const first = yield* appInstallActor(installId);
      const second = yield* appInstallActor(installId);

      yield* db.app.update({ where: { id: appId }, data: { name: "Acme Releases" } });

      const renamed = yield* appInstallActor(installId);
      const actor = yield* db.actor.findUniqueOrThrow({ where: { id: first.id } });

      expect(second.id).toBe(first.id);
      expect(renamed.id).toBe(first.id);
      expect(actor).toMatchObject({
        kind: "app",
        appInstallId: installId,
        memberId: null,
        appStreamId: null,
        displayName: "Acme Releases",
      });
    }).pipe(Effect.provide(InstallTestLayer)),
  );
});
