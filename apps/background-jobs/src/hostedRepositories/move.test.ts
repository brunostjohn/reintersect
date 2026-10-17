import type { HarnessV1RequestTransformation } from "@ai-sdk/harness";
import type {
  HarnessSandboxSession,
  HostedRepositoryRecord,
  VercelSandboxInstance,
} from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { HostedRepositories, VercelSandbox } from "@reintersect/effect/services";
import {
  CodeStorageTest,
  CodeStorageTestLayer,
  GithubRepositoriesAppTest,
  GithubRepositoriesAppTestLayer,
  githubRepositoriesTestInstallation,
  PosthogTest,
} from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { ConfigProvider, Effect, Exit, Layer, Option } from "effect";
import { moveHostedRepositoryToGithub } from "./move";

const APP_ID = "app-hosted-repository-move";
const MIRROR_HEAD = "mirror-head-sha";
const RACED_HEAD = "raced-head-sha";

interface MirrorScenarioOptions {
  readonly pushExitCode: number;
  readonly pushedDuringMove?: boolean;
}

const mirrorSandbox = ({ pushExitCode, pushedDuringMove = false }: MirrorScenarioOptions) => {
  const added: Array<HarnessV1RequestTransformation> = [];
  const withdrawn: Array<HarnessV1RequestTransformation> = [];

  const rules = {
    installedTransformations: Effect.sync(() => added),
    reissueCredential: () => Effect.void,
    withdrawRequestTransformations: (
      predicate: (rule: HarnessV1RequestTransformation) => boolean,
    ) =>
      Effect.sync(() => {
        withdrawn.push(...added.filter(predicate));
      }),
    session: {
      addRequestTransformations: (
        transformations: ReadonlyArray<HarnessV1RequestTransformation>,
      ) => {
        added.push(...transformations);

        return Promise.resolve();
      },
    },
  } as unknown as HarnessSandboxSession;

  const sandbox = {
    runCommand: ({ args = [] }: { readonly args?: ReadonlyArray<string> }) =>
      Effect.sync(() => {
        const exitCode = args.includes("push") ? pushExitCode : 0;
        const sourceHead = pushedDuringMove ? RACED_HEAD : MIRROR_HEAD;
        const outputs: ReadonlyArray<readonly [string, string]> = [
          ["rev-parse", `${MIRROR_HEAD}\n`],
          ["for-each-ref", `${MIRROR_HEAD} refs/heads/main\n`],
          ["ls-remote", `${sourceHead}\trefs/heads/main\n`],
        ];
        const output = outputs.find(([command]) => args.includes(command))?.[1] ?? "";

        return { commandId: "command", exitCode, output, stdout: output, stderr: "" };
      }),
    harnessSession: () => Effect.succeed(rules),
  } as unknown as VercelSandboxInstance;

  const layer = Layer.succeed(VercelSandbox, {
    createSandbox: () => Effect.succeed(sandbox),
  } as unknown as VercelSandbox);

  return { added, withdrawn, layer };
};

const testLayer = (vercel: Layer.Layer<VercelSandbox>) =>
  HostedRepositories.DefaultWithoutDependencies.pipe(
    Layer.provideMerge(Layer.mergeAll(CodeStorageTestLayer, GithubRepositoriesAppTestLayer)),
    Layer.provideMerge(createAllDbsLayer({ seed: true })),
    Layer.merge(vercel),
  );

const CONFIG = ConfigProvider.fromMap(new Map([["CODING_SANDBOX_IMAGE", "coding:test"]])).pipe(
  ConfigProvider.orElse(() => ConfigProvider.fromEnv()),
);

const seedSource = Effect.gen(function* () {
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
        github: { repositorySelection: "all", targetType: "Organization", rateLimitedUntil: null },
      },
    },
  });

  const { repository } = yield* repositories.create({
    workspaceId: REINTERSECT_ORG_ID,
    creatorMemberId: BRUNO_MEMBER_ID,
    kind: "AppSource",
    name: "oncall-handover",
    preferGithub: false,
  });

  yield* repositories.recordPush({ repository, headSha: MIRROR_HEAD, bootstrap: true });
  yield* db.app.create({
    data: {
      id: APP_ID,
      slug: APP_ID,
      name: "On-call handover",
      organizationId: REINTERSECT_ORG_ID,
      ownerMemberId: BRUNO_MEMBER_ID,
      clientId: `client-${APP_ID}`,
      sourceRepositoryId: repository.id,
    },
  });

  return repository;
});

const startMove = (source: HostedRepositoryRecord) =>
  Effect.flatMap(HostedRepositories, (repositories) =>
    repositories.beginMove(source).pipe(
      Effect.flatMap((moving) =>
        repositories.prepareMoveTarget({
          source: moving,
          owner: "acme",
          name: "oncall-handover",
        }),
      ),
    ),
  );

const move = (repositoryId: string) =>
  moveHostedRepositoryToGithub({
    repositoryId,
    owner: "acme",
    name: "oncall-handover",
    wireDeploys: true,
    memberId: BRUNO_MEMBER_ID,
  });

describe("moveHostedRepositoryToGithub", () => {
  it.effect(
    "mirrors into a new GitHub repository, links the app and wires its deploys",
    () => {
      const mirror = mirrorSandbox({ pushExitCode: 0 });

      return Effect.gen(function* () {
        const db = yield* PrismaService;
        const codeStorage = yield* CodeStorageTest;
        const github = yield* GithubRepositoriesAppTest;
        const posthog = yield* PosthogTest;

        const source = yield* seedSource;

        yield* startMove(source);

        const moved = yield* move(source.id);

        const sourceRow = yield* db.hostedRepository.findUniqueOrThrow({
          where: { id: source.id },
        });
        const app = yield* db.app.findUniqueOrThrow({ where: { id: APP_ID } });
        const trusts = yield* db.appGithubTrust.findMany({ where: { appId: APP_ID } });
        const events = yield* posthog.getCapturedEvents;

        expect(moved.deploys).toBe("wired");
        expect(moved.repository.status).toBe("Active");
        expect(moved.repository.headSha).toStrictEqual(Option.some(MIRROR_HEAD));
        expect(moved.repository.location).toMatchObject({
          _tag: "GitHub",
          owner: "acme",
          name: "oncall-handover",
        });
        expect(sourceRow).toMatchObject({ status: "Moved", movedToId: moved.repository.id });
        expect(app.sourceRepositoryId).toBe(moved.repository.id);
        expect(trusts).toMatchObject([
          {
            repository: "acme/oncall-handover",
            ref: null,
            environment: null,
            defaultBranch: "main",
          },
        ]);
        expect(yield* github.variables).toMatchObject([
          { variable: "REINTERSECT_APP_ID", value: APP_ID, owner: "acme" },
        ]);
        expect(mirror.added).toHaveLength(2);
        expect(mirror.withdrawn).toHaveLength(2);
        expect(yield* codeStorage.repositories).toHaveLength(1);
        expect(
          events.filter(({ event }) => event === "hosted_repository_moved_to_github"),
        ).toMatchObject([
          { properties: { status: "moved", deploys: "wired", kind: "app_source" } },
        ]);
      }).pipe(Effect.provide(testLayer(mirror.layer)), Effect.withConfigProvider(CONFIG));
    },
    { timeout: 30_000 },
  );

  it.effect(
    "leaves the code.storage source active and linked when the mirror fails",
    () => {
      const mirror = mirrorSandbox({ pushExitCode: 1 });

      return Effect.gen(function* () {
        const db = yield* PrismaService;
        const codeStorage = yield* CodeStorageTest;
        const posthog = yield* PosthogTest;

        const source = yield* seedSource;

        yield* startMove(source);

        const exit = yield* Effect.exit(move(source.id));

        const sourceRow = yield* db.hostedRepository.findUniqueOrThrow({
          where: { id: source.id },
        });
        const target = yield* db.hostedRepository.findFirstOrThrow({
          where: { provider: "GitHub", organizationId: REINTERSECT_ORG_ID },
        });
        const app = yield* db.app.findUniqueOrThrow({ where: { id: APP_ID } });
        const events = yield* posthog.getCapturedEvents;

        expect(Exit.isFailure(exit)).toBe(true);
        expect(sourceRow).toMatchObject({
          status: "Active",
          headSha: MIRROR_HEAD,
          movedToId: target.id,
          moveStartedAt: null,
        });
        expect(target).toMatchObject({ status: "Retired", headSha: null });
        expect(app.sourceRepositoryId).toBe(source.id);
        expect(yield* db.appGithubTrust.count({ where: { appId: APP_ID } })).toBe(0);
        expect(yield* codeStorage.repositories).toHaveLength(1);
        expect(mirror.withdrawn).toHaveLength(mirror.added.length);
        expect(
          events.filter(({ event }) => event === "hosted_repository_moved_to_github"),
        ).toMatchObject([{ properties: { status: "failed", failure_reason: "mirror_failed" } }]);
      }).pipe(Effect.provide(testLayer(mirror.layer)), Effect.withConfigProvider(CONFIG));
    },
    { timeout: 30_000 },
  );

  it.effect(
    "reuses the empty GitHub repository a failed move left behind",
    () => {
      const failing = mirrorSandbox({ pushExitCode: 1 });

      return Effect.gen(function* () {
        const db = yield* PrismaService;
        const github = yield* GithubRepositoriesAppTest;

        const source = yield* seedSource;

        yield* startMove(source);
        yield* Effect.exit(move(source.id));
        yield* startMove(source);

        const moved = yield* move(source.id).pipe(
          Effect.provide(mirrorSandbox({ pushExitCode: 0 }).layer),
        );

        expect(yield* github.created).toHaveLength(1);
        expect(moved.repository.location).toMatchObject({ name: "oncall-handover" });
        expect(yield* db.hostedRepository.count({ where: { provider: "GitHub" } })).toBe(1);
      }).pipe(Effect.provide(testLayer(failing.layer)), Effect.withConfigProvider(CONFIG));
    },
    { timeout: 30_000 },
  );

  it.effect(
    "restores the source and retires the prepared target when GitHub stops answering",
    () => {
      const mirror = mirrorSandbox({ pushExitCode: 0 });

      return Effect.gen(function* () {
        const db = yield* PrismaService;
        const github = yield* GithubRepositoriesAppTest;
        const posthog = yield* PosthogTest;

        const source = yield* seedSource;
        const target = yield* startMove(source);

        yield* github.failInstallations;

        const exit = yield* Effect.exit(move(source.id));

        const sourceRow = yield* db.hostedRepository.findUniqueOrThrow({
          where: { id: source.id },
        });
        const targetRow = yield* db.hostedRepository.findUniqueOrThrow({
          where: { id: target.id },
        });
        const events = yield* posthog.getCapturedEvents;

        expect(Exit.isFailure(exit)).toBe(true);
        expect(sourceRow).toMatchObject({
          status: "Active",
          movedToId: target.id,
          moveStartedAt: null,
        });
        expect(targetRow).toMatchObject({ status: "Retired", headSha: null });
        expect(yield* db.hostedRepository.count({ where: { status: "Moving" } })).toBe(0);
        expect(
          events.filter(({ event }) => event === "hosted_repository_moved_to_github"),
        ).toMatchObject([{ properties: { status: "failed" } }]);
      }).pipe(Effect.provide(testLayer(mirror.layer)), Effect.withConfigProvider(CONFIG));
    },
    { timeout: 30_000 },
  );

  it.effect(
    "fails the move and keeps the source when someone pushes to it during the mirror",
    () => {
      const mirror = mirrorSandbox({ pushExitCode: 0, pushedDuringMove: true });

      return Effect.gen(function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const source = yield* seedSource;
        const target = yield* startMove(source);
        const exit = yield* Effect.exit(move(source.id));

        const sourceRow = yield* db.hostedRepository.findUniqueOrThrow({
          where: { id: source.id },
        });
        const targetRow = yield* db.hostedRepository.findUniqueOrThrow({
          where: { id: target.id },
        });
        const app = yield* db.app.findUniqueOrThrow({ where: { id: APP_ID } });
        const events = yield* posthog.getCapturedEvents;

        expect(Exit.isFailure(exit)).toBe(true);
        expect(sourceRow).toMatchObject({ status: "Active", moveStartedAt: null });
        expect(targetRow).toMatchObject({ status: "Retired", headSha: null });
        expect(app.sourceRepositoryId).toBe(source.id);
        expect(
          events.filter(({ event }) => event === "hosted_repository_moved_to_github"),
        ).toMatchObject([{ properties: { status: "failed", failure_reason: "mirror_failed" } }]);
      }).pipe(Effect.provide(testLayer(mirror.layer)), Effect.withConfigProvider(CONFIG));
    },
    { timeout: 30_000 },
  );

  it.effect(
    "refuses a source whose move the RPC didn't begin and leaves it untouched",
    () => {
      const mirror = mirrorSandbox({ pushExitCode: 0 });

      return Effect.gen(function* () {
        const db = yield* PrismaService;
        const github = yield* GithubRepositoriesAppTest;

        const source = yield* seedSource;
        const exit = yield* Effect.exit(move(source.id));

        const sourceRow = yield* db.hostedRepository.findUniqueOrThrow({
          where: { id: source.id },
        });

        expect(Exit.isFailure(exit)).toBe(true);
        expect(sourceRow).toMatchObject({ status: "Active", movedToId: null });
        expect(yield* github.created).toEqual([]);
        expect(mirror.added).toEqual([]);
      }).pipe(Effect.provide(testLayer(mirror.layer)), Effect.withConfigProvider(CONFIG));
    },
    { timeout: 30_000 },
  );
});
