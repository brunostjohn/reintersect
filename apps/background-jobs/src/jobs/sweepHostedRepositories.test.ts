import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { HostedRepositories } from "@reintersect/effect/services";
import {
  CodeStorageTest,
  CodeStorageTestLayer,
  GithubRepositoriesAppTest,
  GithubRepositoriesAppTestLayer,
  githubRepositoriesTestInstallation,
} from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Duration, Effect, Layer, Option, TestClock } from "effect";
import { SweepHostedRepositories } from "./sweepHostedRepositories";

const NOW = new Date("2026-10-17T12:00:00.000Z");

const ago = (duration: Duration.Duration) => new Date(NOW.getTime() - Duration.toMillis(duration));

const TestLayer = HostedRepositories.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(Layer.mergeAll(CodeStorageTestLayer, GithubRepositoriesAppTestLayer)),
  Layer.provideMerge(createAllDbsLayer({ seed: true })),
);

const createSource = Effect.gen(function* () {
  const repositories = yield* HostedRepositories;

  const { repository } = yield* repositories.create({
    workspaceId: REINTERSECT_ORG_ID,
    creatorMemberId: BRUNO_MEMBER_ID,
    kind: "AppSource",
    name: "oncall-handover",
    preferGithub: false,
  });

  return repository.id;
});

const statusOf = (id: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.hostedRepository.findUniqueOrThrow({ where: { id }, select: { status: true } }),
  ).pipe(Effect.map(({ status }) => status));

const codeStorageNameOf = (id: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.hostedRepository.findUniqueOrThrow({ where: { id }, select: { codeStorageName: true } }),
  ).pipe(Effect.map(({ codeStorageName }) => Option.fromNullable(codeStorageName)));

const sweep = SweepHostedRepositories.run({}, Option.none());

describe("SweepHostedRepositories", () => {
  it.effect(
    "deletes a moved code.storage copy seven days after the move, not sooner",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const codeStorage = yield* CodeStorageTest;

        yield* TestClock.setTime(NOW.getTime());

        const expired = yield* createSource;
        const recent = yield* createSource;

        yield* db.hostedRepository.update({
          where: { id: expired },
          data: { status: "Moved", movedAt: ago(Duration.days(8)) },
        });
        yield* db.hostedRepository.update({
          where: { id: recent },
          data: { status: "Moved", movedAt: ago(Duration.days(2)) },
        });

        const expiredName = yield* codeStorageNameOf(expired);

        yield* sweep;

        const remaining = (yield* codeStorage.repositories).map(({ name }) => name);

        expect(yield* statusOf(expired)).toBe("Retired");
        expect(yield* statusOf(recent)).toBe("Moved");
        expect(Option.exists(expiredName, (name) => remaining.includes(name))).toBe(false);
        expect(remaining).toHaveLength(1);
      }).pipe(Effect.provide(TestLayer)),
    { timeout: 30_000 },
  );

  it.effect(
    "keeps the code.storage source of an archived app",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const codeStorage = yield* CodeStorageTest;

        yield* TestClock.setTime(NOW.getTime());

        const source = yield* createSource;

        yield* db.app.create({
          data: {
            id: "app-archived-source",
            slug: "app-archived-source",
            name: "Archived source",
            organizationId: REINTERSECT_ORG_ID,
            ownerMemberId: BRUNO_MEMBER_ID,
            clientId: "client-app-archived-source",
            archivedAt: ago(Duration.days(30)),
            sourceRepositoryId: source,
          },
        });
        yield* sweep;

        expect(yield* statusOf(source)).toBe("Active");
        expect(yield* codeStorage.repositories).toHaveLength(1);
      }).pipe(Effect.provide(TestLayer)),
    { timeout: 30_000 },
  );

  it.effect(
    "restores a source whose move stalled and retires its half-made target",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const codeStorage = yield* CodeStorageTest;

        yield* TestClock.setTime(NOW.getTime());

        const source = yield* createSource;
        const target = yield* db.hostedRepository.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            createdByMemberId: BRUNO_MEMBER_ID,
            kind: "AppSource",
            provider: "GitHub",
            name: "oncall-handover",
            githubOwner: "acme",
            githubName: "oncall-handover",
            githubRepositoryId: "4242",
            status: "Moving",
            moveStartedAt: ago(Duration.hours(2)),
          },
        });

        yield* db.hostedRepository.update({
          where: { id: source },
          data: { status: "Moving", moveStartedAt: ago(Duration.hours(2)), movedToId: target.id },
        });
        yield* sweep;

        expect(yield* statusOf(source)).toBe("Active");
        expect(yield* statusOf(target.id)).toBe("Retired");
        expect(yield* codeStorage.repositories).toHaveLength(1);
      }).pipe(Effect.provide(TestLayer)),
    { timeout: 30_000 },
  );

  it.effect(
    "restores a move the RPC began whose job never ran",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const repositories = yield* HostedRepositories;
        const github = yield* GithubRepositoriesAppTest;

        yield* github.install(githubRepositoriesTestInstallation("acme"));
        yield* db.workspaceIntegration.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            provider: "Github",
            accountLabel: "acme",
            metadata: {
              github: {
                repositorySelection: "all",
                targetType: "Organization",
                rateLimitedUntil: null,
              },
            },
          },
        });
        yield* TestClock.setTime(ago(Duration.hours(2)).getTime());

        const sourceId = yield* createSource;
        const source = yield* repositories.get(sourceId);
        const moving = yield* repositories.beginMove(source);
        const target = yield* repositories.prepareMoveTarget({
          source: moving,
          owner: "acme",
          name: "oncall-handover",
        });

        yield* TestClock.setTime(NOW.getTime());
        yield* sweep;

        expect(yield* statusOf(sourceId)).toBe("Active");
        expect(yield* statusOf(target.id)).toBe("Retired");
        expect(yield* db.hostedRepository.count({ where: { status: "Moving" } })).toBe(0);
      }).pipe(Effect.provide(TestLayer)),
    { timeout: 30_000 },
  );
});
