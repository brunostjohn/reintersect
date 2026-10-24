import { describe, expect, it } from "@effect/vitest";
import { AUSTIN_MEMBER_ID, FABIA_MEMBER_ID, PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import {
  AUSTIN_CTX,
  createAllDbsLayer,
  FABIA_CTX,
  runZQL,
  seedApp,
  seedAppInstall,
} from "#__test__/index";
import { appInstallQueries } from "#queries/appInstalls";

describe("appInstalls.workspace", () => {
  it.effect(
    "lists the workspace's live installs with their app and published version to members",
    () =>
      Effect.gen(function* () {
        const installed = yield* seedApp();
        const uninstalled = yield* seedApp();
        const devOnly = yield* seedApp({ ownerMemberId: FABIA_MEMBER_ID });
        const installId = yield* seedAppInstall(installed);

        yield* seedAppInstall({ ...uninstalled, status: "Revoked" });
        yield* seedAppInstall({ ...devOnly, kind: "DevMember", memberId: FABIA_MEMBER_ID });

        const installs = yield* runZQL(
          appInstallQueries.workspace.fn({ args: {}, ctx: FABIA_CTX }),
        );

        expect(installs.map(({ id }) => id)).toStrictEqual([installId]);
        expect(installs[0]?.app?.name).toBe("Deploy board");
        expect(installs[0]?.app?.versions?.id).toBe(installed.versionId);
        expect(installs[0]?.version?.id).toBe(installed.versionId);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("appInstalls.mine", () => {
  it.effect(
    "lists only the caller's own development installs",
    () =>
      Effect.gen(function* () {
        const app = yield* seedApp({ ownerMemberId: FABIA_MEMBER_ID });
        const fabiaInstall = yield* seedAppInstall({
          ...app,
          kind: "DevMember",
          memberId: FABIA_MEMBER_ID,
        });

        yield* seedAppInstall({ ...app, kind: "DevMember", memberId: AUSTIN_MEMBER_ID });
        yield* seedAppInstall(app);

        const fabia = yield* runZQL(appInstallQueries.mine.fn({ args: {}, ctx: FABIA_CTX }));
        const austin = yield* runZQL(appInstallQueries.mine.fn({ args: {}, ctx: AUSTIN_CTX }));

        expect(fabia.map(({ id }) => id)).toStrictEqual([fabiaInstall]);
        expect(austin.map(({ id }) => id)).not.toContain(fabiaInstall);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("appInstalls hide the system app", () => {
  it.effect(
    "leaves the workspace's system install out of the workspace list",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const visible = yield* seedApp();
        const system = yield* seedApp();
        const visibleInstall = yield* seedAppInstall(visible);
        const systemInstall = yield* seedAppInstall(system);

        yield* db.app.update({
          where: { id: system.appId },
          data: { system: true, ownerMemberId: null },
        });

        const installs = yield* runZQL(
          appInstallQueries.workspace.fn({ args: {}, ctx: FABIA_CTX }),
        );
        const ids = installs.map(({ id }) => id);

        expect(ids).toContain(visibleInstall);
        expect(ids).not.toContain(systemInstall);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
