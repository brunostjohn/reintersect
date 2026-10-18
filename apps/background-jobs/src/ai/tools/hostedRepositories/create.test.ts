import type { HostedRepositoryProviderName } from "@reintersect/database/agentTranscript";
import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import {
  GITHUB_REPOSITORIES_APP_SLUG_CONFIG,
  HostedRepositories,
} from "@reintersect/effect/services";
import {
  CodeStorageTest,
  GithubRepositoriesAppTest,
  GithubRepositoriesAppTestLayer,
  githubRepositoriesTestInstallation,
} from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import {
  WORKSPACE_CONFIGURATION_PATH,
  type WorkspacePackageManager,
  workspaceConfiguration,
} from "create-reintersect/workspaceConfiguration";
import { ConfigProvider, Effect, Layer, Option } from "effect";
import { createHostedRepository } from "./create";
import {
  asMember,
  BRUNO,
  capturedEvents,
  commitCallOf,
  HostedRepositoriesTestLayer,
  LOCAL_HEAD,
  pushCallOf,
  scenarioSandbox,
} from "./hostedRepositoryToolFixtures";
import { withHostedRefusals } from "./refusals";

const APP_ID = "app-oncall-handover";
const APP_SLUG = "oncall-handover";
const PROJECT = `/reintersect/sandbox/reintersect-apps/${APP_SLUG}`;
const FABIA = { memberId: FABIA_MEMBER_ID, userId: FABIA_USER_ID, orgId: REINTERSECT_ORG_ID };
const INSTALL_URL = "https://github.com/apps/reintersect-repositories/installations/new";

const WithRepositoriesAppSlug = ConfigProvider.fromMap(
  new Map([[GITHUB_REPOSITORIES_APP_SLUG_CONFIG, "reintersect-repositories"]]),
).pipe(ConfigProvider.orElse(() => ConfigProvider.fromEnv()));

const seedApp = (ownerMemberId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.app.create({
      data: {
        id: APP_ID,
        slug: APP_SLUG,
        name: "On-call handover",
        organizationId: REINTERSECT_ORG_ID,
        ownerMemberId,
        clientId: `rac_${APP_SLUG}`,
      },
    }),
  );

const connectWorkspaceGithub = Effect.flatMap(PrismaService, (db) =>
  db.workspaceIntegration.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      provider: "Github",
      accountLabel: "acme",
      metadata: {
        github: { repositorySelection: "all", targetType: "Organization", rateLimitedUntil: null },
      },
    },
  }),
);

const connectGithub = Effect.gen(function* () {
  const github = yield* GithubRepositoriesAppTest;

  yield* github.install(githubRepositoriesTestInstallation("acme"));
  yield* connectWorkspaceGithub;
});

const sourceRepositoryOf = (appId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.app.findUniqueOrThrow({ where: { id: appId }, select: { sourceRepositoryId: true } }),
  ).pipe(Effect.map(({ sourceRepositoryId }) => sourceRepositoryId));

const NoCodeStorageLayer = HostedRepositories.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(GithubRepositoriesAppTestLayer),
  Layer.provideMerge(createAllDbsLayer({ seed: true })),
);

const create = (
  run: ReturnType<typeof scenarioSandbox>,
  user = BRUNO,
  provider?: HostedRepositoryProviderName,
) =>
  withHostedRefusals(
    createHostedRepository({ kind: "AppSource", appId: APP_ID, path: PROJECT, provider }),
  ).pipe(asMember(user), Effect.provide(run.workspace));

describe("CreateHostedRepository", () => {
  it.scoped(
    "creates a private GitHub repository, links the app and makes the bootstrap push",
    () =>
      Effect.gen(function* () {
        const github = yield* GithubRepositoriesAppTest;

        yield* connectGithub;
        yield* seedApp(BRUNO_MEMBER_ID);

        const run = scenarioSandbox();
        const output = yield* create(run);
        const push = pushCallOf(run.calls);
        const commit = commitCallOf(run.calls);

        expect(output).toMatchObject({
          status: "created",
          repository: {
            provider: "github",
            url: `https://github.com/acme/${APP_SLUG}`,
            defaultBranch: "main",
            headSha: LOCAL_HEAD,
            appId: APP_ID,
          },
          path: PROJECT,
          pushed: true,
          linkedAppId: APP_ID,
          githubUnavailableReason: null,
        });
        expect(output).not.toHaveProperty("githubFix");
        expect(output.status === "created" && output.next).toContain("fast-forwards");
        expect(yield* github.created).toHaveLength(1);
        expect(yield* sourceRepositoryOf(APP_ID)).toBe(
          output.status === "created" ? output.repository.repositoryId : undefined,
        );
        expect(Option.map(push, ({ args }) => args)).toEqual(
          Option.some(expect.arrayContaining(["--force-with-lease=refs/heads/main:"])),
        );
        expect(Option.map(commit, ({ environment }) => environment.GIT_COMMITTER_EMAIL)).toEqual(
          Option.some("agent@users.noreply.reintersect.com"),
        );
        expect(run.config.get("reintersect.repository")).toBe(
          output.status === "created" ? output.repository.repositoryId : undefined,
        );

        const created = yield* capturedEvents("hosted_repository_created");
        const pushed = yield* capturedEvents("hosted_repository_pushed");
        const linked = yield* capturedEvents("app_source_linked");

        expect(created.map(({ properties }) => properties)).toMatchObject([
          { kind: "app_source", provider: "github", agent_kind: "claudeCode", linked_app: true },
        ]);
        expect(created[0]?.properties).not.toHaveProperty("github_unavailable_reason");
        expect(pushed.map(({ properties }) => properties)).toMatchObject([
          { provider: "github", bootstrap: true, committed: true, agent_kind: "claudeCode" },
        ]);
        expect(linked.map(({ properties }) => properties)).toMatchObject([
          { app_id: APP_ID, provider: "github", via: "create" },
        ]);
      }).pipe(Effect.provide(HostedRepositoriesTestLayer)),
    { timeout: 30_000 },
  );

  it.scoped(
    "keeps the source on code.storage and says why when GitHub isn't connected",
    () =>
      Effect.gen(function* () {
        const codeStorage = yield* CodeStorageTest;

        yield* seedApp(BRUNO_MEMBER_ID);

        const output = yield* create(scenarioSandbox());

        expect(output).toMatchObject({
          status: "created",
          repository: { provider: "code_storage", appId: APP_ID },
          pushed: true,
          githubUnavailableReason: "not-connected",
          githubFix: { reason: "not-connected", url: null },
        });
        expect(output.status === "created" && output.next).toContain("Reintersect stores");
        expect(output.status === "created" && output.next).toContain("githubFix");
        expect(yield* codeStorage.repositories).toHaveLength(1);
        expect(
          (yield* capturedEvents("hosted_repository_created")).map(({ properties }) => properties),
        ).toMatchObject([{ provider: "code_storage", github_unavailable_reason: "not_connected" }]);
      }).pipe(Effect.provide(HostedRepositoriesTestLayer)),
    { timeout: 30_000 },
  );

  it.scoped(
    "keeps the source in Reintersect when asked to, even with GitHub connected",
    () =>
      Effect.gen(function* () {
        const github = yield* GithubRepositoriesAppTest;
        const codeStorage = yield* CodeStorageTest;

        yield* connectGithub;
        yield* seedApp(BRUNO_MEMBER_ID);

        const output = yield* create(scenarioSandbox(), BRUNO, "code_storage");

        expect(output).toMatchObject({
          status: "created",
          repository: { provider: "code_storage", url: null, appId: APP_ID },
          pushed: true,
          linkedAppId: APP_ID,
          githubUnavailableReason: null,
        });
        expect(output).not.toHaveProperty("githubFix");
        expect(yield* github.created).toHaveLength(0);
        expect(yield* codeStorage.repositories).toHaveLength(1);
        expect(
          (yield* capturedEvents("hosted_repository_created")).map(({ properties }) => properties),
        ).toMatchObject([{ provider: "code_storage", requested_provider: "code_storage" }]);
      }).pipe(Effect.provide(HostedRepositoriesTestLayer)),
    { timeout: 30_000 },
  );

  it.scoped(
    "records that no provider was asked for when the agent leaves it out",
    () =>
      Effect.gen(function* () {
        yield* connectGithub;
        yield* seedApp(BRUNO_MEMBER_ID);

        yield* create(scenarioSandbox());

        expect(
          (yield* capturedEvents("hosted_repository_created")).map(({ properties }) => properties),
        ).toMatchObject([{ provider: "github", requested_provider: "default" }]);
      }).pipe(Effect.provide(HostedRepositoriesTestLayer)),
    { timeout: 30_000 },
  );

  it.scoped(
    "refuses instead of falling back to GitHub when Reintersect can't keep repositories",
    () =>
      Effect.gen(function* () {
        const github = yield* GithubRepositoriesAppTest;

        yield* connectGithub;
        yield* seedApp(BRUNO_MEMBER_ID);

        const output = yield* create(scenarioSandbox(), BRUNO, "code_storage");

        expect(output).toMatchObject({ status: "refused", reason: "storage-unavailable" });
        expect(yield* github.created).toHaveLength(0);
        expect(yield* sourceRepositoryOf(APP_ID)).toBeNull();
        expect(yield* capturedEvents("hosted_repository_created")).toHaveLength(0);
      }).pipe(Effect.provide(NoCodeStorageLayer)),
    { timeout: 30_000 },
  );

  it.scoped(
    "links the GitHub install page when the Reintersect Repositories app isn't installed",
    () =>
      Effect.gen(function* () {
        yield* connectWorkspaceGithub;
        yield* seedApp(BRUNO_MEMBER_ID);

        const output = yield* create(scenarioSandbox()).pipe(
          Effect.withConfigProvider(WithRepositoriesAppSlug),
        );

        expect(output).toMatchObject({
          status: "created",
          repository: { provider: "code_storage" },
          githubUnavailableReason: "app-not-installed",
          githubFix: { reason: "app-not-installed", url: INSTALL_URL },
        });
      }).pipe(Effect.provide(HostedRepositoriesTestLayer)),
    { timeout: 30_000 },
  );

  it.scoped.each<{
    readonly lockfile: string;
    readonly files: ReadonlyArray<string>;
    readonly packageManager: WorkspacePackageManager;
  }>([
    { lockfile: "pnpm-lock.yaml", files: ["pnpm-lock.yaml"], packageManager: "pnpm" },
    { lockfile: "bun.lock", files: ["bun.lock"], packageManager: "bun" },
    { lockfile: "yarn.lock", files: ["yarn.lock"], packageManager: "yarn" },
    { lockfile: "package-lock.json", files: ["package-lock.json"], packageManager: "npm" },
    { lockfile: "no lockfile", files: [], packageManager: "npm" },
  ])(
    "adds a $packageManager reintersect.toml to a folder with $lockfile",
    ({ files, packageManager }) =>
      Effect.gen(function* () {
        yield* seedApp(BRUNO_MEMBER_ID);

        const run = scenarioSandbox({ files: ["package.json", "src", ...files] });
        const output = yield* create(run);

        expect(output).toMatchObject({ status: "created", workspaceConfiguration: "added" });
        expect(run.written).toEqual([
          {
            path: `${PROJECT}/${WORKSPACE_CONFIGURATION_PATH}`,
            content: workspaceConfiguration({ packageManager, packageManagerPinned: false }),
          },
        ]);
      }).pipe(Effect.provide(HostedRepositoriesTestLayer)),
    { timeout: 30_000 },
  );

  it.scoped(
    "leaves Yarn's version to the folder's own packageManager pin",
    () =>
      Effect.gen(function* () {
        yield* seedApp(BRUNO_MEMBER_ID);

        const run = scenarioSandbox({
          files: ["package.json", "src", "yarn.lock"],
          packageJson: JSON.stringify({ packageManager: "yarn@4.5.0+sha512.0b9bd7a1" }),
        });
        const output = yield* create(run);

        expect(output).toMatchObject({ status: "created", workspaceConfiguration: "added" });
        expect(run.written).toEqual([
          {
            path: `${PROJECT}/${WORKSPACE_CONFIGURATION_PATH}`,
            content: workspaceConfiguration({ packageManager: "yarn", packageManagerPinned: true }),
          },
        ]);
        expect(run.written[0]?.content).not.toContain("[toolchain.versions]");
      }).pipe(Effect.provide(HostedRepositoriesTestLayer)),
    { timeout: 30_000 },
  );

  it.scoped(
    "keeps the folder's own reintersect.toml",
    () =>
      Effect.gen(function* () {
        yield* seedApp(BRUNO_MEMBER_ID);

        const run = scenarioSandbox({
          files: ["package.json", "pnpm-lock.yaml", WORKSPACE_CONFIGURATION_PATH],
        });
        const output = yield* create(run);

        expect(output).toMatchObject({ status: "created", workspaceConfiguration: "existing" });
        expect(run.written).toEqual([]);
      }).pipe(Effect.provide(HostedRepositoriesTestLayer)),
    { timeout: 30_000 },
  );

  it.scoped(
    "refuses before creating anything when the member can't manage the app",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const codeStorage = yield* CodeStorageTest;

        yield* seedApp(BRUNO_MEMBER_ID);

        const output = yield* create(scenarioSandbox(), FABIA);

        expect(output).toMatchObject({ status: "refused", reason: "app-forbidden" });
        expect(yield* db.hostedRepository.count({})).toBe(0);
        expect(yield* codeStorage.repositories).toHaveLength(0);
      }).pipe(Effect.provide(HostedRepositoriesTestLayer)),
    { timeout: 30_000 },
  );

  it.scoped(
    "points at the app's existing repository instead of creating a second one",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const repositories = yield* HostedRepositories;

        const { repository } = yield* repositories.create({
          workspaceId: REINTERSECT_ORG_ID,
          creatorMemberId: BRUNO_MEMBER_ID,
          kind: "AppSource",
          name: APP_SLUG,
          preferGithub: false,
        });

        yield* seedApp(BRUNO_MEMBER_ID);
        yield* db.app.update({
          where: { id: APP_ID },
          data: { sourceRepositoryId: repository.id },
        });

        const output = yield* create(scenarioSandbox());

        expect(output).toMatchObject({
          status: "refused",
          reason: "app-already-linked",
          repositoryId: repository.id,
        });
        expect(output.status === "refused" && output.recovery).toContain("CloneHostedRepository");
        expect(yield* db.hostedRepository.count({})).toBe(1);
      }).pipe(Effect.provide(HostedRepositoriesTestLayer)),
    { timeout: 30_000 },
  );

  it.scoped(
    "refuses files that look like secrets before it creates the repository",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedApp(BRUNO_MEMBER_ID);

        const output = yield* create(scenarioSandbox({ untracked: ["src/index.ts", ".env"] }));

        expect(output).toMatchObject({ status: "refused", reason: "secret-files" });
        expect(yield* db.hostedRepository.count({})).toBe(0);
      }).pipe(Effect.provide(HostedRepositoriesTestLayer)),
    { timeout: 30_000 },
  );

  it.scoped(
    "keeps the new repository and reports a refused first push with how to recover",
    () =>
      Effect.gen(function* () {
        yield* seedApp(BRUNO_MEMBER_ID);

        const output = yield* create(
          scenarioSandbox({
            push: { exitCode: 1, output: "! [rejected] HEAD -> main (stale info)" },
          }),
        );

        expect(output).toMatchObject({
          status: "created",
          pushed: false,
          headSha: null,
          linkedAppId: APP_ID,
          pushRefusal: { status: "refused", reason: "branch-moved" },
        });
        expect(yield* capturedEvents("hosted_repository_pushed")).toHaveLength(0);
      }).pipe(Effect.provide(HostedRepositoriesTestLayer)),
    { timeout: 30_000 },
  );

  it.scoped(
    "refuses a folder outside the sandbox",
    () =>
      Effect.gen(function* () {
        const run = scenarioSandbox();
        const output = yield* withHostedRefusals(
          createHostedRepository({ kind: "AppSource", path: "/etc/passwd" }),
        ).pipe(asMember(BRUNO), Effect.provide(run.workspace));

        expect(output).toMatchObject({ status: "refused", reason: "invalid-path" });
        expect(run.calls).toHaveLength(0);
      }).pipe(Effect.provide(HostedRepositoriesTestLayer)),
    { timeout: 30_000 },
  );
});
