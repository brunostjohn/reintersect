import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { HostedRepositories } from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import { CodingActionableError, CodingEnvironmentUnavailableError } from "#ai/tools/coding/errors";
import { cloneHostedRepository, pullHostedRepository, pushHostedRepository } from "./checkout";
import {
  asMember,
  BRUNO,
  capturedEvents,
  HostedRepositoriesTestLayer,
  LOCAL_HEAD,
  pushCallOf,
  scenarioSandbox,
} from "./hostedRepositoryToolFixtures";
import { withHostedRefusals } from "./refusals";

const REMOTE_HEAD = "remote-head-sha";
const CLONE = "/reintersect/sandbox/reintersect-apps/oncall-handover";

const seedRepository = (headSha: Option.Option<string>) =>
  Effect.gen(function* () {
    const repositories = yield* HostedRepositories;

    const { repository } = yield* repositories.create({
      workspaceId: REINTERSECT_ORG_ID,
      creatorMemberId: BRUNO_MEMBER_ID,
      kind: "AppSource",
      name: "oncall-handover",
      preferGithub: false,
    });

    yield* Effect.transposeMapOption(headSha, (sha) =>
      repositories.recordPush({ repository, headSha: sha, bootstrap: true }),
    );

    return repository;
  });

const markedClone = (repositoryId: string) => ({
  gitRepository: true,
  config: { "reintersect.repository": repositoryId },
});

const COMPLETED_SETUP = {
  taskId: "setup-task",
  state: "completed",
  durationMilliseconds: 4200,
  steps: [{ command: "npm ci", output: "added 214 packages", state: "completed" }],
  warnings: [],
} as const;

const SETUP_OUTPUT = "npm ERR! The package-lock.json is out of date";

describe("CloneHostedRepository", () => {
  it.scoped(
    "clones the default branch into the app folder and records the clone",
    () =>
      Effect.gen(function* () {
        const repository = yield* seedRepository(Option.some(REMOTE_HEAD));
        const run = scenarioSandbox({ remoteHeads: `${REMOTE_HEAD}\trefs/heads/main\n` });

        const output = yield* withHostedRefusals(
          cloneHostedRepository({ repositoryId: repository.id }),
        ).pipe(asMember(BRUNO), Effect.provide(run.workspace));

        expect(output).toMatchObject({
          status: "cloned",
          path: CLONE,
          branch: "main",
          headSha: REMOTE_HEAD,
          repository: { repositoryId: repository.id, provider: "code_storage", url: null },
        });
        expect(run.config.get("reintersect.repository")).toBe(repository.id);
        expect(
          (yield* capturedEvents("hosted_repository_cloned")).map(({ properties }) => properties),
        ).toMatchObject([{ repository_id: repository.id, empty: false, agent_kind: "claudeCode" }]);
      }).pipe(Effect.provide(HostedRepositoriesTestLayer)),
    { timeout: 30_000 },
  );

  it.scoped(
    "runs the repository's workspace setup after a fresh clone and reports it",
    () =>
      Effect.gen(function* () {
        const repository = yield* seedRepository(Option.some(REMOTE_HEAD));
        const run = scenarioSandbox({
          remoteHeads: `${REMOTE_HEAD}\trefs/heads/main\n`,
          checkoutSetup: Effect.succeed(Option.some(COMPLETED_SETUP)),
        });

        const output = yield* withHostedRefusals(
          cloneHostedRepository({ repositoryId: repository.id }),
        ).pipe(asMember(BRUNO), Effect.provide(run.workspace));

        expect(output).toMatchObject({ status: "cloned", path: CLONE, setup: COMPLETED_SETUP });
        expect(run.setups).toMatchObject([
          { repositoryId: repository.id, name: "oncall-handover", path: CLONE },
        ]);
      }).pipe(Effect.provide(HostedRepositoriesTestLayer)),
    { timeout: 30_000 },
  );

  it.scoped(
    "says setup was skipped when the clone has no reintersect.toml",
    () =>
      Effect.gen(function* () {
        const repository = yield* seedRepository(Option.some(REMOTE_HEAD));
        const run = scenarioSandbox({ remoteHeads: `${REMOTE_HEAD}\trefs/heads/main\n` });

        const output = yield* withHostedRefusals(
          cloneHostedRepository({ repositoryId: repository.id }),
        ).pipe(asMember(BRUNO), Effect.provide(run.workspace));

        expect(output).toMatchObject({
          status: "cloned",
          setup: { state: "skipped", message: expect.stringContaining("reintersect.toml") },
        });
      }).pipe(Effect.provide(HostedRepositoriesTestLayer)),
    { timeout: 30_000 },
  );

  it.scoped.each([
    {
      cause: "a setup command fails",
      failure: new CodingActionableError({
        code: "SETUP_FAILED",
        message:
          "Repository setup couldn't run the workspace init commands. This command failed: npm ci",
        context: SETUP_OUTPUT,
        suggestedRecovery:
          "Read the setup output above, then fix reintersect.toml or the failing command and open the repository again.",
      }),
      setup: {
        state: "failed",
        message:
          "Repository setup couldn't run the workspace init commands. This command failed: npm ci",
        output: SETUP_OUTPUT,
      },
    },
    {
      cause: "the sandbox can't run setup",
      failure: new CodingEnvironmentUnavailableError({
        message: "The coding environment couldn't set up the repository.",
      }),
      setup: {
        state: "failed",
        message: "The coding environment couldn't set up the repository.",
      },
    },
  ])(
    "keeps the clone and reports the failed setup when $cause",
    ({ failure, setup }) =>
      Effect.gen(function* () {
        const repository = yield* seedRepository(Option.some(REMOTE_HEAD));
        const run = scenarioSandbox({
          remoteHeads: `${REMOTE_HEAD}\trefs/heads/main\n`,
          checkoutSetup: Effect.fail(failure),
        });

        const output = yield* withHostedRefusals(
          cloneHostedRepository({ repositoryId: repository.id }),
        ).pipe(asMember(BRUNO), Effect.provide(run.workspace));

        expect(output).toMatchObject({
          status: "cloned",
          path: CLONE,
          headSha: REMOTE_HEAD,
          setup: { ...setup, recovery: expect.stringContaining("fix reintersect.toml") },
        });
        expect(run.config.get("reintersect.repository")).toBe(repository.id);
        expect(run.shellCommands.filter((command) => command.startsWith("rm "))).toEqual([]);
        expect(
          (yield* capturedEvents("hosted_repository_cloned")).map(({ properties }) => properties),
        ).toMatchObject([{ repository_id: repository.id }]);
      }).pipe(Effect.provide(HostedRepositoriesTestLayer)),
    { timeout: 30_000 },
  );

  it.scoped(
    "runs no setup for an existing clone or an empty repository",
    () =>
      Effect.gen(function* () {
        const existing = yield* seedRepository(Option.some(REMOTE_HEAD));
        const empty = yield* seedRepository(Option.none());
        const existingRun = scenarioSandbox({
          ...markedClone(existing.id),
          head: REMOTE_HEAD,
          checkoutSetup: Effect.succeed(Option.some(COMPLETED_SETUP)),
        });
        const emptyRun = scenarioSandbox({
          checkoutSetup: Effect.succeed(Option.some(COMPLETED_SETUP)),
        });

        const outputs = yield* Effect.all([
          withHostedRefusals(
            cloneHostedRepository({ repositoryId: existing.id, path: CLONE }),
          ).pipe(asMember(BRUNO), Effect.provide(existingRun.workspace)),
          withHostedRefusals(
            cloneHostedRepository({
              repositoryId: empty.id,
              path: "/reintersect/sandbox/reintersect-apps/empty-app",
            }),
          ).pipe(asMember(BRUNO), Effect.provide(emptyRun.workspace)),
        ]);

        expect(outputs).toMatchObject([
          { status: "already-cloned" },
          { status: "initialized-empty" },
        ]);
        expect(outputs.map((output) => "setup" in output)).toEqual([false, false]);
        expect([...existingRun.setups, ...emptyRun.setups]).toEqual([]);
      }).pipe(Effect.provide(HostedRepositoriesTestLayer)),
    { timeout: 30_000 },
  );

  it.scoped(
    "leaves an existing clone alone and records nothing",
    () =>
      Effect.gen(function* () {
        const repository = yield* seedRepository(Option.some(REMOTE_HEAD));
        const run = scenarioSandbox({ ...markedClone(repository.id), head: REMOTE_HEAD });

        const output = yield* withHostedRefusals(
          cloneHostedRepository({ repositoryId: repository.id, path: CLONE }),
        ).pipe(asMember(BRUNO), Effect.provide(run.workspace));

        expect(output).toMatchObject({ status: "already-cloned", headSha: REMOTE_HEAD });
        expect(yield* capturedEvents("hosted_repository_cloned")).toHaveLength(0);
      }).pipe(Effect.provide(HostedRepositoriesTestLayer)),
    { timeout: 30_000 },
  );

  it.scoped(
    "answers with the new repositoryId when the repository moved to GitHub",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const source = yield* seedRepository(Option.some(REMOTE_HEAD));
        const target = yield* seedRepository(Option.some(REMOTE_HEAD));

        yield* db.hostedRepository.update({
          where: { id: source.id },
          data: { status: "Moved", movedToId: target.id, movedAt: new Date() },
        });

        const run = scenarioSandbox();
        const output = yield* withHostedRefusals(
          cloneHostedRepository({ repositoryId: source.id }),
        ).pipe(asMember(BRUNO), Effect.provide(run.workspace));

        expect(output).toMatchObject({
          status: "refused",
          reason: "repository-moved",
          repositoryId: target.id,
        });
        expect(run.calls).toHaveLength(0);
      }).pipe(Effect.provide(HostedRepositoriesTestLayer)),
    { timeout: 30_000 },
  );
});

describe("PullHostedRepository", () => {
  it.scoped(
    "fast-forwards a clone to the remote's default branch",
    () =>
      Effect.gen(function* () {
        const repository = yield* seedRepository(Option.some(REMOTE_HEAD));
        const run = scenarioSandbox({
          ...markedClone(repository.id),
          head: "older-sha",
          remoteHeads: `${REMOTE_HEAD}\trefs/heads/main\n`,
        });

        const output = yield* withHostedRefusals(
          pullHostedRepository({ repositoryId: repository.id, path: CLONE }),
        ).pipe(asMember(BRUNO), Effect.provide(run.workspace));

        expect(output).toMatchObject({
          status: "fast-forwarded",
          headSha: REMOTE_HEAD,
          remoteSha: REMOTE_HEAD,
        });
      }).pipe(Effect.provide(HostedRepositoriesTestLayer)),
    { timeout: 30_000 },
  );

  it.scoped(
    "refuses a folder that is a clone of another repository",
    () =>
      Effect.gen(function* () {
        const repository = yield* seedRepository(Option.some(REMOTE_HEAD));
        const run = scenarioSandbox(markedClone("another-repository"));

        const output = yield* withHostedRefusals(
          pullHostedRepository({ repositoryId: repository.id, path: CLONE }),
        ).pipe(asMember(BRUNO), Effect.provide(run.workspace));

        expect(output).toMatchObject({ status: "refused", reason: "checkout-mismatch" });
      }).pipe(Effect.provide(HostedRepositoriesTestLayer)),
    { timeout: 30_000 },
  );
});

describe("PushHostedRepository", () => {
  it.scoped(
    "commits what changed and fast-forwards the default branch without a lease",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const repository = yield* seedRepository(Option.some(REMOTE_HEAD));
        const run = scenarioSandbox({
          ...markedClone(repository.id),
          head: REMOTE_HEAD,
          remoteHeads: `${REMOTE_HEAD}\trefs/heads/main\n`,
        });

        const output = yield* withHostedRefusals(
          pushHostedRepository({
            repositoryId: repository.id,
            path: CLONE,
            message: "Add a snooze button",
          }),
        ).pipe(asMember(BRUNO), Effect.provide(run.workspace));
        const push = pushCallOf(run.calls);
        const stored = yield* db.hostedRepository.findUniqueOrThrow({
          where: { id: repository.id },
          select: { headSha: true },
        });

        expect(output).toMatchObject({
          status: "pushed",
          headSha: LOCAL_HEAD,
          committed: true,
          firstPush: false,
          repository: { headSha: LOCAL_HEAD },
        });
        expect(stored.headSha).toBe(LOCAL_HEAD);
        expect(
          Option.exists(push, ({ args }) => args.some((arg) => arg.startsWith("--force"))),
        ).toBe(false);
        expect(
          (yield* capturedEvents("hosted_repository_pushed")).map(({ properties }) => properties),
        ).toMatchObject([{ bootstrap: false, committed: true, provider: "code_storage" }]);
      }).pipe(Effect.provide(HostedRepositoriesTestLayer)),
    { timeout: 30_000 },
  );

  it.scoped(
    "turns each rejected push into a refusal that says how to recover",
    () =>
      Effect.gen(function* () {
        const cases = [
          {
            output: "! [rejected] HEAD -> main (fetch first)",
            reason: "branch-moved",
            recovery: /PullHostedRepository/u,
          },
          {
            output: "remote: error: GH006: Protected branch update failed for refs/heads/main.",
            reason: "protected-branch",
            recovery: /OpenRepository/u,
          },
          {
            output:
              "refusing to allow a GitHub App to create or update workflow `.github/workflows/reintersect.yml` without `workflows` permission",
            reason: "workflows-permission",
            recovery: /OpenRepository.+pull request.+Workflows permission/u,
          },
        ];

        const repository = yield* seedRepository(Option.some(REMOTE_HEAD));
        const outputs = yield* Effect.forEach(cases, ({ output }) =>
          withHostedRefusals(
            pushHostedRepository({ repositoryId: repository.id, path: CLONE }),
          ).pipe(
            asMember(BRUNO),
            Effect.provide(
              scenarioSandbox({
                ...markedClone(repository.id),
                head: REMOTE_HEAD,
                remoteHeads: `${REMOTE_HEAD}\trefs/heads/main\n`,
                push: { exitCode: 1, output },
              }).workspace,
            ),
          ),
        );

        expect(outputs).toMatchObject(
          cases.map(({ reason, recovery }) => ({
            status: "refused",
            reason,
            recovery: expect.stringMatching(recovery),
          })),
        );
        expect(yield* capturedEvents("hosted_repository_pushed")).toHaveLength(0);
      }).pipe(Effect.provide(HostedRepositoriesTestLayer)),
    { timeout: 30_000 },
  );

  it.scoped(
    "refuses a push while the repository is moving to GitHub",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const repository = yield* seedRepository(Option.some(REMOTE_HEAD));

        yield* db.hostedRepository.update({
          where: { id: repository.id },
          data: { status: "Moving", moveStartedAt: new Date() },
        });

        const run = scenarioSandbox(markedClone(repository.id));
        const output = yield* withHostedRefusals(
          pushHostedRepository({ repositoryId: repository.id, path: CLONE }),
        ).pipe(asMember(BRUNO), Effect.provide(run.workspace));

        expect(output).toMatchObject({ status: "refused", reason: "repository-moving" });
        expect(pushCallOf(run.calls)).toEqual(Option.none());
      }).pipe(Effect.provide(HostedRepositoriesTestLayer)),
    { timeout: 30_000 },
  );

  it.scoped(
    "answers repository-moving instead of pushed when a move begins during the push",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const repository = yield* seedRepository(Option.some(REMOTE_HEAD));
        const run = scenarioSandbox({
          ...markedClone(repository.id),
          head: REMOTE_HEAD,
          remoteHeads: `${REMOTE_HEAD}\trefs/heads/main\n`,
          onPush: db.hostedRepository.update({
            where: { id: repository.id },
            data: { status: "Moving", moveStartedAt: new Date() },
          }),
        });

        const output = yield* withHostedRefusals(
          pushHostedRepository({ repositoryId: repository.id, path: CLONE }),
        ).pipe(asMember(BRUNO), Effect.provide(run.workspace));

        expect(output).toMatchObject({ status: "refused", reason: "repository-moving" });
        expect(Option.isSome(pushCallOf(run.calls))).toBe(true);
        expect(yield* capturedEvents("hosted_repository_pushed")).toHaveLength(0);
      }).pipe(Effect.provide(HostedRepositoriesTestLayer)),
    { timeout: 30_000 },
  );

  it.scoped(
    "answers repository-moved with the GitHub repository when the move finished during the push",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const repository = yield* seedRepository(Option.some(REMOTE_HEAD));
        const moved = yield* db.hostedRepository.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            createdByMemberId: BRUNO_MEMBER_ID,
            kind: "AppSource",
            provider: "GitHub",
            name: "oncall-handover",
            githubOwner: "acme",
            githubName: "oncall-handover",
            githubRepositoryId: "4242",
            headSha: REMOTE_HEAD,
          },
          select: { id: true },
        });
        const run = scenarioSandbox({
          ...markedClone(repository.id),
          head: REMOTE_HEAD,
          remoteHeads: `${REMOTE_HEAD}\trefs/heads/main\n`,
          onPush: db.hostedRepository.update({
            where: { id: repository.id },
            data: { status: "Moved", movedToId: moved.id, movedAt: new Date() },
          }),
        });

        const output = yield* withHostedRefusals(
          pushHostedRepository({ repositoryId: repository.id, path: CLONE }),
        ).pipe(asMember(BRUNO), Effect.provide(run.workspace));

        expect(output).toMatchObject({
          status: "refused",
          reason: "repository-moved",
          repositoryId: moved.id,
        });
        expect(yield* capturedEvents("hosted_repository_pushed")).toHaveLength(0);
      }).pipe(Effect.provide(HostedRepositoriesTestLayer)),
    { timeout: 30_000 },
  );
});
