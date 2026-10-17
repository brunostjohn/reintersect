import { Headers } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { AddJobError, BackgroundJobs } from "@reintersect/background-jobs";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import { PrismaService } from "@reintersect/database";
import {
  AppRuntime,
  HostedRepositoryGithubUnavailableError,
  HostedRepositoryMoveInProgressError,
  HostedRepositoryMoveRefusedError,
  HostedRepositoryNameTakenError,
} from "@reintersect/effect/services";
import { AppSecretsEncryptionTestLayer, GithubRepositoriesAppTest } from "@reintersect/effect/test";
import { Array, ConfigProvider, Effect, Exit, Layer, Option } from "effect";
import { vi } from "vitest";
import { recordingCloudflare } from "#apps/runtime/testFixtures";
import { UnauthorizedError } from "#errors/index";
import { AppSourceMoveUnavailableError, AppSourceNotFoundError } from "./errors";
import { AppsRPCLive } from "./handlers";
import { AppsRPC } from "./rpc";
import {
  ADMIN,
  actingAs,
  connectGithub,
  GITHUB_OWNER,
  MEMBER,
  OWNER,
  RegistryRpcServicesTestLayer,
  RegistryTestLayer,
  SOURCE_SLUG,
  seedCodeStorageSource,
  seedGithubSource,
  seedRegistryApp,
} from "./testFixtures";

vi.mock("./flag", () => ({
  integrationsEnabled: () => Effect.succeed(true),
}));

const SourceTestLayer = AppRuntime.DefaultWithoutDependencies.pipe(
  Layer.provide(Layer.merge(recordingCloudflare([]), AppSecretsEncryptionTestLayer)),
  Layer.provideMerge(Layer.merge(RegistryTestLayer, RegistryRpcServicesTestLayer)),
);

const INSTALL_SLUG_CONFIG = ConfigProvider.fromMap(
  new Map([["GITHUB_REPOSITORIES_APP_SLUG", "reintersect-repositories"]]),
);

const targetHandler = AppsRPC.accessHandler("GetAppSourceGithubTarget").pipe(
  Effect.provide(AppsRPCLive),
);
const moveHandler = AppsRPC.accessHandler("MoveAppSourceToGithub").pipe(
  Effect.provide(AppsRPCLive),
);

const targetAs = (member: typeof OWNER, appId: string) =>
  targetHandler.pipe(
    Effect.provide(actingAs(member)),
    Effect.flatMap((target) => target({ appId }, Headers.empty)),
  );

interface MoveAsOptions {
  readonly member: typeof OWNER;
  readonly appId: string;
  readonly repositoryName?: string;
  readonly wireDeploys?: boolean;
}

const moveAs = ({
  member,
  appId,
  repositoryName = SOURCE_SLUG,
  wireDeploys = true,
}: MoveAsOptions) =>
  moveHandler.pipe(
    Effect.provide(actingAs(member)),
    Effect.flatMap((move) => move({ appId, repositoryName, wireDeploys }, Headers.empty)),
  );

describe("AppsRPC GetAppSourceGithubTarget", () => {
  it.effect("suggests the slug, skipping names the workspace already uses on GitHub", () =>
    Effect.gen(function* () {
      const app = yield* seedRegistryApp({ slug: SOURCE_SLUG });

      yield* connectGithub({ installed: true });
      yield* seedCodeStorageSource({ appId: app.id });
      yield* seedGithubSource({ name: SOURCE_SLUG });

      expect(yield* targetAs(OWNER, app.id)).toStrictEqual({
        status: "ready",
        accountLogin: GITHUB_OWNER,
        suggestedName: `${SOURCE_SLUG}-2`,
      });
      expect(yield* targetAs(ADMIN, app.id)).toMatchObject({ status: "ready" });
    }).pipe(Effect.provide(SourceTestLayer)),
  );

  it.effect("skips names GitHub already has outside the workspace", () =>
    Effect.gen(function* () {
      const github = yield* GithubRepositoriesAppTest;

      const app = yield* seedRegistryApp({ slug: SOURCE_SLUG });

      yield* connectGithub({ installed: true });
      yield* seedCodeStorageSource({ appId: app.id });
      yield* github.takeName(GITHUB_OWNER, SOURCE_SLUG);
      yield* github.takeName(GITHUB_OWNER, `${SOURCE_SLUG}-2`);

      expect(yield* targetAs(OWNER, app.id)).toStrictEqual({
        status: "ready",
        accountLogin: GITHUB_OWNER,
        suggestedName: `${SOURCE_SLUG}-3`,
      });
      expect(yield* github.created).toEqual([]);
    }).pipe(Effect.provide(SourceTestLayer)),
  );

  it.effect("names the reason and links the install page when GitHub can't take the source", () =>
    Effect.gen(function* () {
      const app = yield* seedRegistryApp({ slug: SOURCE_SLUG });

      expect(yield* targetAs(OWNER, app.id)).toStrictEqual({
        status: "unavailable",
        reason: "not-connected",
        url: null,
      });

      yield* connectGithub({ installed: false });

      expect(yield* targetAs(OWNER, app.id)).toStrictEqual({
        status: "unavailable",
        reason: "app-not-installed",
        url: "https://github.com/apps/reintersect-repositories/installations/new",
      });
    }).pipe(Effect.provide(SourceTestLayer), Effect.withConfigProvider(INSTALL_SLUG_CONFIG)),
  );

  it.effect("answers only the app's owner and workspace admins", () =>
    Effect.gen(function* () {
      const app = yield* seedRegistryApp({ slug: SOURCE_SLUG });

      const exit = yield* Effect.exit(targetAs(MEMBER, app.id));

      expect(exit).toStrictEqual(
        Exit.fail(
          new UnauthorizedError({
            message: "Only the app owner and workspace admins can manage this app",
          }),
        ),
      );
    }).pipe(Effect.provide(SourceTestLayer)),
  );
});

describe("AppsRPC MoveAppSourceToGithub", () => {
  it.effect("creates the private repository and queues one attempt of the move", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const jobs = yield* BackgroundJobsTest;
      const github = yield* GithubRepositoriesAppTest;

      const app = yield* seedRegistryApp({ slug: SOURCE_SLUG });

      yield* connectGithub({ installed: true });

      const source = yield* seedCodeStorageSource({ appId: app.id });
      const moved = yield* moveAs({ member: ADMIN, appId: app.id, wireDeploys: false });

      const sourceRow = yield* db.hostedRepository.findUniqueOrThrow({ where: { id: source.id } });
      const target = yield* db.hostedRepository.findFirstOrThrow({
        where: { provider: "GitHub", githubOwner: GITHUB_OWNER },
      });
      const scheduled = Array.filter(
        yield* jobs.getScheduledJobs,
        ({ jobId }) => jobId === "move-hosted-repository-to-github",
      );

      expect(moved).toStrictEqual({ repositoryId: source.id, state: "Moving" });
      expect(yield* github.created).toMatchObject([{ owner: GITHUB_OWNER, name: SOURCE_SLUG }]);
      expect(sourceRow).toMatchObject({ status: "Moving", movedToId: target.id });
      expect(target).toMatchObject({ status: "Moving", githubName: SOURCE_SLUG, headSha: null });
      expect(scheduled).toStrictEqual([
        {
          jobId: "move-hosted-repository-to-github",
          payload: {
            repositoryId: source.id,
            owner: GITHUB_OWNER,
            name: SOURCE_SLUG,
            wireDeploys: false,
            memberId: ADMIN.memberId,
          },
          idempotencyKey: expect.stringMatching(new RegExp(`^${source.id}:`)),
          options: { attempts: 1 },
        },
      ]);
      expect(sourceRow.moveStartedAt).not.toBeNull();
    }).pipe(Effect.provide(SourceTestLayer)),
  );

  it.effect("creates exactly the typed name instead of the slug", () =>
    Effect.gen(function* () {
      const github = yield* GithubRepositoriesAppTest;

      const app = yield* seedRegistryApp({ slug: SOURCE_SLUG });

      yield* connectGithub({ installed: true });
      yield* seedCodeStorageSource({ appId: app.id });
      yield* moveAs({ member: OWNER, appId: app.id, repositoryName: "handover-bot" });

      expect(yield* github.created).toMatchObject([{ owner: GITHUB_OWNER, name: "handover-bot" }]);
    }).pipe(Effect.provide(SourceTestLayer)),
  );

  it.effect("refuses a second move while the first one runs", () =>
    Effect.gen(function* () {
      const jobs = yield* BackgroundJobsTest;

      const app = yield* seedRegistryApp({ slug: SOURCE_SLUG });

      yield* connectGithub({ installed: true });

      const source = yield* seedCodeStorageSource({ appId: app.id });

      yield* moveAs({ member: OWNER, appId: app.id });

      const again = yield* Effect.exit(moveAs({ member: OWNER, appId: app.id }));

      expect(again).toStrictEqual(
        Exit.fail(
          new HostedRepositoryMoveInProgressError({
            repositoryId: source.id,
            message: "This app's source is already moving to GitHub",
          }),
        ),
      );
      expect(yield* jobs.getScheduledJobs).toHaveLength(1);
    }).pipe(Effect.provide(SourceTestLayer)),
  );

  it.effect("refuses sources already on GitHub and apps without a source", () =>
    Effect.gen(function* () {
      const onGithub = yield* seedRegistryApp({ slug: SOURCE_SLUG });
      const bare = yield* seedRegistryApp({ slug: "bare-app" });

      yield* connectGithub({ installed: true });

      const repository = yield* seedGithubSource({ appId: onGithub.id, name: SOURCE_SLUG });
      const githubExit = yield* Effect.exit(moveAs({ member: OWNER, appId: onGithub.id }));
      const bareExit = yield* Effect.exit(moveAs({ member: OWNER, appId: bare.id }));

      expect(githubExit).toStrictEqual(
        Exit.fail(
          new HostedRepositoryMoveRefusedError({
            repositoryId: repository.id,
            reason: "already-on-github",
            status: "Active",
            message: "This app's source is already on GitHub",
          }),
        ),
      );
      expect(bareExit).toStrictEqual(Exit.fail(new AppSourceNotFoundError({ appId: bare.id })));
    }).pipe(Effect.provide(SourceTestLayer)),
  );

  it.effect("names the GitHub blocker and a taken name without queueing anything", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const jobs = yield* BackgroundJobsTest;
      const github = yield* GithubRepositoriesAppTest;

      const app = yield* seedRegistryApp({ slug: SOURCE_SLUG });
      const source = yield* seedCodeStorageSource({ appId: app.id });

      const disconnected = yield* Effect.exit(moveAs({ member: OWNER, appId: app.id }));

      yield* connectGithub({ installed: true });
      yield* github.takeName(GITHUB_OWNER, SOURCE_SLUG);

      const taken = yield* Effect.exit(moveAs({ member: OWNER, appId: app.id }));

      expect(disconnected).toStrictEqual(
        Exit.fail(
          new HostedRepositoryGithubUnavailableError({
            reason: "not-connected",
            message: "The workspace's GitHub organization can't receive this repository",
          }),
        ),
      );
      expect(taken).toStrictEqual(
        Exit.fail(
          new HostedRepositoryNameTakenError({
            owner: GITHUB_OWNER,
            name: SOURCE_SLUG,
            message: `${GITHUB_OWNER} already has a repository named ${SOURCE_SLUG}`,
          }),
        ),
      );
      expect(yield* github.created).toEqual([]);
      expect(yield* jobs.getScheduledJobs).toHaveLength(0);
      expect(
        yield* db.hostedRepository.findUniqueOrThrow({ where: { id: source.id } }),
      ).toMatchObject({ status: "Active", moveStartedAt: null });
    }).pipe(Effect.provide(SourceTestLayer)),
  );

  it.effect("restores the source and retires the target when the move can't be queued", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const app = yield* seedRegistryApp({ slug: SOURCE_SLUG });

      yield* connectGithub({ installed: true });

      const source = yield* seedCodeStorageSource({ appId: app.id });
      const refuseJobs = ((jobId: string) =>
        Effect.fail(
          new AddJobError({ jobId, originalError: Option.none() }),
        )) as unknown as BackgroundJobs;
      const exit = yield* Effect.exit(
        moveAs({ member: OWNER, appId: app.id }).pipe(
          Effect.provideService(BackgroundJobs, refuseJobs),
        ),
      );

      const sourceRow = yield* db.hostedRepository.findUniqueOrThrow({ where: { id: source.id } });
      const target = yield* db.hostedRepository.findFirstOrThrow({
        where: { provider: "GitHub", githubOwner: GITHUB_OWNER },
      });

      expect(exit).toStrictEqual(Exit.fail(new AppSourceMoveUnavailableError({ appId: app.id })));
      expect(sourceRow).toMatchObject({
        status: "Active",
        movedToId: target.id,
        moveStartedAt: null,
      });
      expect(target).toMatchObject({ status: "Retired", headSha: null });
      expect(yield* db.hostedRepository.count({ where: { status: "Moving" } })).toBe(0);
    }).pipe(Effect.provide(SourceTestLayer)),
  );

  it.effect("lets only one of two admins moving at once begin the move", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const jobs = yield* BackgroundJobsTest;
      const github = yield* GithubRepositoriesAppTest;

      const app = yield* seedRegistryApp({ slug: SOURCE_SLUG });

      yield* connectGithub({ installed: true });

      const source = yield* seedCodeStorageSource({ appId: app.id });
      const exits = yield* Effect.all(
        Array.map([OWNER, ADMIN], (member) => Effect.exit(moveAs({ member, appId: app.id }))),
        { concurrency: "unbounded" },
      );

      const sourceRow = yield* db.hostedRepository.findUniqueOrThrow({ where: { id: source.id } });

      expect(Array.filter(exits, Exit.isSuccess)).toHaveLength(1);
      expect(Array.filter(exits, Exit.isFailure)).toStrictEqual([
        Exit.fail(
          new HostedRepositoryMoveInProgressError({
            repositoryId: source.id,
            message: "This app's source is already moving to GitHub",
          }),
        ),
      ]);
      expect(sourceRow.status).toBe("Moving");
      expect(yield* github.created).toHaveLength(1);
      expect(yield* jobs.getScheduledJobs).toHaveLength(1);
      expect(
        yield* db.hostedRepository.count({ where: { provider: "GitHub", status: "Moving" } }),
      ).toBe(1);
    }).pipe(Effect.provide(SourceTestLayer)),
  );

  it.effect("is only for the app's owner and workspace admins", () =>
    Effect.gen(function* () {
      const jobs = yield* BackgroundJobsTest;

      const app = yield* seedRegistryApp({ slug: SOURCE_SLUG });

      yield* connectGithub({ installed: true });
      yield* seedCodeStorageSource({ appId: app.id });

      const exit = yield* Effect.exit(moveAs({ member: MEMBER, appId: app.id }));

      expect(exit).toStrictEqual(
        Exit.fail(
          new UnauthorizedError({
            message: "Only the app owner and workspace admins can manage this app",
          }),
        ),
      );
      expect(yield* jobs.getScheduledJobs).toHaveLength(0);
    }).pipe(Effect.provide(SourceTestLayer)),
  );
});
