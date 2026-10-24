import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import {
  AUSTIN_CTX,
  BRUNO_CTX,
  createAllDbsLayer,
  FABIA_CTX,
  queryJoins,
  runZQL,
  seedApp,
  seedAppInstall,
} from "#__test__/index";
import { appQueries } from "#queries/apps";

type Ctx = typeof BRUNO_CTX;

const appFor = (appId: string, ctx: Ctx) => runZQL(appQueries.byId.fn({ args: { appId }, ctx }));

describe("apps.mine", () => {
  it.effect(
    "lists the caller's live apps, newest first",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const older = yield* seedApp({ ownerMemberId: BRUNO_MEMBER_ID });
        const newer = yield* seedApp({ ownerMemberId: BRUNO_MEMBER_ID });

        yield* seedApp({ ownerMemberId: BRUNO_MEMBER_ID, archivedAt: new Date() });
        yield* seedApp({ ownerMemberId: FABIA_MEMBER_ID });
        yield* db.app.update({
          where: { id: older.appId },
          data: { createdAt: new Date("2030-01-01T00:00:00.000Z") },
        });
        yield* db.app.update({
          where: { id: newer.appId },
          data: { createdAt: new Date("2030-01-02T00:00:00.000Z") },
        });

        const mine = yield* runZQL(appQueries.mine.fn({ args: {}, ctx: BRUNO_CTX }));

        expect(mine.map(({ id }) => id)).toStrictEqual([newer.appId, older.appId]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("apps.byId", () => {
  it.effect(
    "opens an app to its owner and workspace admins only",
    () =>
      Effect.gen(function* () {
        const fabiaApp = yield* seedApp({ ownerMemberId: FABIA_MEMBER_ID });
        const brunoApp = yield* seedApp({ ownerMemberId: BRUNO_MEMBER_ID });
        const installId = yield* seedAppInstall({
          appId: fabiaApp.appId,
          versionId: fabiaApp.versionId,
        });

        yield* seedAppInstall({
          appId: fabiaApp.appId,
          versionId: fabiaApp.versionId,
          status: "Revoked",
        });

        const forOwner = yield* appFor(fabiaApp.appId, FABIA_CTX);

        expect(forOwner?.versions.map(({ id }) => id)).toStrictEqual([fabiaApp.versionId]);
        expect(forOwner?.installs.map(({ id }) => id)).toStrictEqual([installId]);
        expect((yield* appFor(fabiaApp.appId, AUSTIN_CTX))?.id).toBe(fabiaApp.appId);
        expect((yield* appFor(fabiaApp.appId, BRUNO_CTX))?.id).toBe(fabiaApp.appId);
        expect(yield* appFor(brunoApp.appId, FABIA_CTX)).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "carries the app's source repository and the GitHub repository it is moving to",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const app = yield* seedApp({ ownerMemberId: FABIA_MEMBER_ID });
        const bare = yield* seedApp({ ownerMemberId: FABIA_MEMBER_ID });
        const targetId = createId();
        const sourceId = createId();

        yield* db.hostedRepository.create({
          data: {
            id: targetId,
            organizationId: REINTERSECT_ORG_ID,
            kind: "AppSource",
            provider: "GitHub",
            name: "deploy-board",
            githubOwner: "acme",
            githubName: "deploy-board",
            githubRepositoryId: "4242",
            status: "Moving",
          },
        });
        yield* db.hostedRepository.create({
          data: {
            id: sourceId,
            organizationId: REINTERSECT_ORG_ID,
            createdByMemberId: FABIA_MEMBER_ID,
            kind: "AppSource",
            provider: "CodeStorage",
            name: "deploy-board",
            codeStorageName: `development/${REINTERSECT_ORG_ID}/${sourceId}`,
            headSha: "4be81d09c2f7aa13",
            movedToId: targetId,
          },
        });
        yield* db.app.update({ where: { id: app.appId }, data: { sourceRepositoryId: sourceId } });

        const forOwner = yield* appFor(app.appId, FABIA_CTX);
        const forAdmin = yield* appFor(app.appId, AUSTIN_CTX);

        expect(forOwner?.sourceRepository).toMatchObject({
          id: sourceId,
          provider: "CodeStorage",
          status: "Active",
          headSha: "4be81d09c2f7aa13",
          movedTo: { id: targetId, status: "Moving", githubOwner: "acme" },
        });
        expect(forAdmin?.sourceRepository?.id).toBe(sourceId);
        expect((yield* appFor(bare.appId, FABIA_CTX))?.sourceRepository).toBeNull();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it("gates workspace admins with a plain exists beside the owner check", () => {
    const joins = queryJoins(appQueries.byId.fn({ args: { appId: "app_1" }, ctx: FABIA_CTX }));

    expect(joins.map(({ path, scalar }) => [path, scalar === true])).toEqual([
      ["app>organization", false],
      ["app>organization>members", false],
    ]);
  });
});

describe("apps hide the system app", () => {
  it.effect(
    "leaves the workspace's system app out of mine and byId, even for admins",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const system = yield* seedApp({ ownerMemberId: BRUNO_MEMBER_ID });

        yield* db.app.update({
          where: { id: system.appId },
          data: { system: true, ownerMemberId: null },
        });

        const mine = yield* runZQL(appQueries.mine.fn({ args: {}, ctx: BRUNO_CTX }));

        expect(mine.map(({ id }) => id)).not.toContain(system.appId);
        expect(yield* appFor(system.appId, BRUNO_CTX)).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
