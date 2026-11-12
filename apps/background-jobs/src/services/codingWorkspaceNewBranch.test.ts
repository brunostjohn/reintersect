import type { MemberAgentConversationCodingRepository } from "@reintersect/database";
import type { VercelSandboxInstance } from "@reintersect/effect/services";
import type { RepositoryAccess } from "./codingWorkspaceRepositoryClone";
import { Buffer } from "node:buffer";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService, CurrentUser } from "@reintersect/effect/services";
import {
  Array,
  Deferred,
  Effect,
  Fiber,
  FiberId,
  Layer,
  Option,
  Redacted,
  Ref,
  Runtime,
} from "effect";
import { vi } from "vitest";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { GithubCoding } from "#services/githubCoding";
import { continueOpenRepository } from "./codingWorkspaceHandedBranch";
import { switchToNewBranch } from "./codingWorkspaceNewBranch";

const URL = "https://github.com/acme/widget.git";
const BRANCH = "reintersect/start-new-work";
const PREVIOUS_BRANCH = "reintersect/previous-task-branch";
const CURRENT_HEAD = "published-source-sha";
const DEFAULT_HEAD = "latest-default-sha";
const START_POINT = "refs/remotes/origin/trunk";
const READ_TOKEN = "test-read-token";
const READ_HEADER = `Authorization: Basic ${Buffer.from(`x-access-token:${READ_TOKEN}`).toString("base64")}`;

interface SandboxCall {
  readonly command: string;
  readonly args: ReadonlyArray<string>;
  readonly cwd?: string;
  readonly environment?: Readonly<Record<string, string>>;
}

interface ScenarioOptions {
  readonly existing?: Partial<MemberAgentConversationCodingRepository>;
  readonly status?: string;
  readonly localBranches?: ReadonlyArray<string>;
  readonly setupRunning?: boolean;
  readonly foregroundCommands?: number;
  readonly unscopedForegroundCommands?: number;
  readonly fetchExitCode?: number;
  readonly checkoutExitCode?: number;
  readonly headExitCode?: number;
  readonly fetchHangs?: boolean;
  readonly updateFails?: boolean;
  readonly updatePending?: boolean;
  readonly captureResult?: Effect.Effect<void, "AnalyticsUnavailable">;
}

const configuredValue = (environment: Readonly<Record<string, string>> | undefined, key: string) =>
  Array.findLast(
    Array.makeBy(Number(environment?.GIT_CONFIG_COUNT ?? 0), (index) => index),
    (index) => environment?.[`GIT_CONFIG_KEY_${index}`] === key,
  ).pipe(Option.map((index) => environment?.[`GIT_CONFIG_VALUE_${index}`] ?? ""));

const scenario = (options: ScenarioOptions = {}) => {
  const existing = {
    id: "repository-row",
    sandboxId: "sandbox-row",
    githubRepositoryId: "123",
    githubInstallationId: "installation-1",
    owner: "acme",
    name: "widget",
    localPath: "/reintersect/sandbox/repositories/acme-widget",
    defaultBranch: "main",
    branchName: PREVIOUS_BRANCH,
    branchHanded: true,
    cacheBypassed: true,
    baseSha: "previous-base-sha",
    publishedHeadSha: "published-remote-sha",
    publishedSourceHeadSha: CURRENT_HEAD,
    pullRequestNumber: 1940,
    pullRequestUrl: "https://github.com/acme/widget/pull/1940",
    pullRequestState: "draft",
    configurationOfferedAt: new Date(0),
    ...options.existing,
  } as MemberAgentConversationCodingRepository;
  const access = {
    repository: {
      repositoryId: "123",
      owner: "acme",
      name: "widget",
      fullName: "acme/widget",
      defaultBranch: "trunk",
      private: true,
    },
    accessToken: "test-installation-token",
    installationId: "installation-1",
  } as unknown as RepositoryAccess;
  const calls: Array<SandboxCall> = [];
  const order: Array<string> = [];
  const checkoutExitCode = options.checkoutExitCode ?? 0;
  const head = Ref.unsafeMake(CURRENT_HEAD);
  const currentRepository = Ref.unsafeMake(existing);
  const fetchStarted = Deferred.unsafeMake<void>(FiberId.none);
  const updateStarted = Deferred.unsafeMake<void>(FiberId.none);
  const updateReleased = Deferred.unsafeMake<void>(FiberId.none);
  const transactionSettled = Deferred.unsafeMake<void>(FiberId.none);
  const answer = (exitCode: number, stdout = "") =>
    Effect.succeed({
      commandId: "command",
      exitCode,
      stdout,
      stderr: "",
      output: exitCode === 0 ? stdout : "fatal: test Git failure",
    });
  const wrapper = {
    executeCommand: (input: Omit<SandboxCall, "args">) =>
      Effect.suspend(() => {
        calls.push({ ...input, args: [] });

        switch (input.command) {
          case "git status --porcelain":
            return answer(0, options.status ?? "");
          case "git rev-parse HEAD":
            return Ref.get(head).pipe(
              Effect.flatMap((sha) => answer(options.headExitCode ?? 0, `${sha}\n`)),
            );
          case "git branch --all --format='%(refname:short)'":
            return answer(0, [existing.branchName, ...(options.localBranches ?? [])].join("\n"));
          case `git -c core.hooksPath=/dev/null checkout '${PREVIOUS_BRANCH}'`:
            return Ref.set(head, CURRENT_HEAD).pipe(Effect.zipRight(answer(0)));
          default:
            if (input.command.includes(" checkout -b")) {
              return Ref.set(head, DEFAULT_HEAD).pipe(
                Effect.when(() => checkoutExitCode === 0),
                Effect.zipRight(answer(checkoutExitCode)),
              );
            }

            return Effect.die(new Error(`Unexpected sandbox command: ${input.command}`));
        }
      }),
    runCommand: (input: SandboxCall) =>
      Effect.suspend(() => {
        calls.push(input);

        switch (input.args[0]) {
          case "fetch":
            if (options.fetchHangs === true) {
              return Deferred.succeed(fetchStarted, undefined).pipe(Effect.zipRight(Effect.never));
            }

            return answer(options.fetchExitCode ?? 0);
          case "ls-remote":
          case "merge-base":
          case "config":
          case "branch":
            return answer(0);
          case "checkout":
            return Ref.set(head, input.args[3] ?? CURRENT_HEAD).pipe(Effect.zipRight(answer(0)));
          default:
            return Effect.die(
              new Error(`Unexpected isolated Git command: ${input.args.join(" ")}`),
            );
        }
      }),
  } as unknown as VercelSandboxInstance;
  const update = vi.fn((input: { readonly data: Record<string, unknown> }) =>
    Effect.gen(function* () {
      order.push("update");

      yield* Deferred.succeed(updateStarted, undefined);
      if (options.updatePending === true) yield* Deferred.await(updateReleased);
      if (options.updateFails === true)
        return yield* Effect.fail("RepositoryUpdateFailed" as const);

      return yield* Ref.updateAndGet(currentRepository, (repository) => ({
        ...repository,
        ...input.data,
      }));
    }),
  );
  const create = vi.fn(() => Effect.die(new Error("Must reuse the existing repository row")));
  const deleteMany = vi.fn(() => Effect.succeed({ count: 1 }));
  const findFirst = vi.fn(() =>
    Effect.succeed(options.setupRunning === true ? { id: "setup-task" } : null),
  );
  const count = vi.fn(
    (input: {
      readonly where: { readonly OR?: ReadonlyArray<{ readonly repositoryId: string | null }> };
    }) =>
      Effect.succeed(
        (options.foregroundCommands ?? 0) +
          (Array.some(input.where.OR ?? [], ({ repositoryId }) => repositoryId === null)
            ? (options.unscopedForegroundCommands ?? 0)
            : 0),
      ),
  );
  const findMessages = vi.fn(() =>
    Effect.succeed([
      {
        content: {
          type: "doc",
          content: [
            {
              type: "paragraph",
              content: [{ type: "text", text: "Please return to PR #1940." }],
            },
          ],
        },
      },
    ]),
  );
  const accessRepository = vi.fn(() => Effect.succeed(access));
  const handedBranch = vi.fn(() =>
    Effect.succeed({
      access,
      branch: PREVIOUS_BRANCH,
      tip: CURRENT_HEAD,
      pullRequest: Option.some({
        number: 1940,
        html_url: "https://github.com/acme/widget/pull/1940",
        draft: true,
        state: "open",
        merged: false,
        title: "Previous task",
        head: { ref: PREVIOUS_BRANCH, sha: CURRENT_HEAD },
        base: { ref: "trunk" },
      }),
    }),
  );
  const assertBranchWritable = vi.fn(() => Effect.void);
  const readCredential = vi.fn(() => Effect.succeed({ token: Redacted.make(READ_TOKEN) }));
  const revokeCredential = vi.fn((_token: Redacted.Redacted<string>) => Effect.void);
  const closePullRequest = vi.fn(() => Effect.die(new Error("Must not close the previous PR")));
  const capture = vi.fn((_event: string, _properties: Record<string, unknown>) =>
    Effect.sync(() => order.push("capture")).pipe(
      Effect.zipRight(options.captureResult ?? Effect.void),
    ),
  );
  const currentUser = { memberId: "member-1", orgId: "org-1", userId: "user-1" };
  const forSubject = vi.fn(() => ({ capture }));
  const layer = Layer.mergeAll(
    Layer.succeed(PrismaService, {
      $transaction: <Success, Failure, Requirements>(
        transaction: Effect.Effect<Success, Failure, Requirements>,
      ) =>
        Effect.gen(function* () {
          const runtime = yield* Effect.runtime<Requirements>();

          const exit = yield* Effect.promise(() =>
            transaction.pipe(
              Effect.tap(() => Effect.sync(() => order.push("commit"))),
              Effect.tap(() => Deferred.succeed(transactionSettled, undefined)),
              Runtime.runPromiseExit(runtime),
            ),
          );

          return yield* exit;
        }),
      $queryRawUnsafe: () => Effect.succeed([]),
      memberAgentConversationTask: { findFirst },
      memberAgentConversationUserMessage: { findMany: findMessages },
      memberAgentConversationCodingCommand: { count },
      memberAgentConversationCodingRepository: {
        findMany: () => Effect.succeed([{ branchName: existing.branchName }]),
        create,
        update,
      },
      memberAgentConversationCodingReviewSnapshot: { deleteMany },
    } as unknown as PrismaService),
    Layer.succeed(GithubCoding, {
      accessRepository,
      handedBranch,
      assertBranchWritable,
      readCredential,
      revokeCredential,
      closePullRequest,
    } as unknown as GithubCoding),
    Layer.succeed(AnalyticsService, { forSubject } as unknown as AnalyticsService),
    Layer.succeed(CurrentUser, currentUser),
    Layer.succeed(CodingConversationContext, { conversationId: "conversation-1" }),
  );
  const run = switchToNewBranch({ existing, branchName: BRANCH, wrapper }).pipe(
    Effect.provide(layer),
  );

  return {
    run,
    layer,
    wrapper,
    currentRepository,
    head,
    existing,
    access,
    calls,
    order,
    fetchStarted,
    updateStarted,
    updateReleased,
    transactionSettled,
    update,
    create,
    deleteMany,
    findFirst,
    count,
    accessRepository,
    handedBranch,
    findMessages,
    assertBranchWritable,
    readCredential,
    revokeCredential,
    closePullRequest,
    capture,
    forSubject,
    currentUser,
  };
};

describe("switchToNewBranch", () => {
  it.effect(
    "fetches the latest default branch with isolated read credentials, not the current HEAD",
    () => {
      const switching = scenario();

      return Effect.gen(function* () {
        const repository = yield* switching.run;
        const fetched = switching.calls.find(({ args }) => args[0] === "fetch");
        const checkout = switching.calls.find(({ command }) => command.includes(" checkout -b"));

        expect(switching.accessRepository).toHaveBeenCalledExactlyOnceWith({
          orgId: "org-1",
          repositoryId: "123",
        });
        expect(switching.assertBranchWritable).toHaveBeenCalledExactlyOnceWith({
          repository: switching.access.repository,
          branch: BRANCH,
        });
        expect(fetched).toMatchObject({
          command: "/usr/bin/git",
          cwd: switching.existing.localPath,
          args: [
            "fetch",
            "--no-tags",
            "--recurse-submodules=no",
            "--no-auto-maintenance",
            URL,
            `+refs/heads/trunk:${START_POINT}`,
          ],
        });
        expect(configuredValue(fetched?.environment, `http.${URL}.extraheader`)).toStrictEqual(
          Option.some(READ_HEADER),
        );
        expect(configuredValue(fetched?.environment, "http.extraHeader")).toStrictEqual(
          Option.none(),
        );
        expect(configuredValue(fetched?.environment, "core.hooksPath")).toStrictEqual(
          Option.some("/dev/null"),
        );
        expect(configuredValue(fetched?.environment, "core.fsmonitor")).toStrictEqual(
          Option.some("false"),
        );
        expect(checkout).toMatchObject({
          cwd: switching.existing.localPath,
          command: `git remote set-url origin '${URL}' && git -c core.hooksPath=/dev/null checkout -b '${BRANCH}' --no-track '${START_POINT}'`,
        });
        expect(switching.calls.findIndex(({ args }) => args[0] === "fetch")).toBeLessThan(
          switching.calls.findIndex(({ command }) => command.includes(" checkout -b")),
        );
        expect(repository.baseSha).toBe(DEFAULT_HEAD);
        expect(repository.baseSha).not.toBe(CURRENT_HEAD);
        expect(switching.readCredential.mock.calls).toStrictEqual([
          [{ installationId: "installation-1", repositoryId: "123" }],
          [{ installationId: "installation-1", repositoryId: "123" }],
        ]);
        expect(
          switching.revokeCredential.mock.calls.map(([token]) => Redacted.value(token)),
        ).toStrictEqual([READ_TOKEN, READ_TOKEN]);
      });
    },
  );

  it.effect(
    "reuses the repository row, resets publication and PR state, and discards its review snapshot",
    () => {
      const switching = scenario();

      return Effect.gen(function* () {
        const repository = yield* switching.run;

        expect(switching.update).toHaveBeenCalledExactlyOnceWith({
          where: { id: switching.existing.id },
          data: {
            sandboxId: "sandbox-row",
            cacheBypassed: true,
            githubInstallationId: "installation-1",
            githubRepositoryId: "123",
            owner: "acme",
            name: "widget",
            localPath: switching.existing.localPath,
            defaultBranch: "trunk",
            baseSha: DEFAULT_HEAD,
            branchName: BRANCH,
            branchHanded: false,
            publishedHeadSha: null,
            publishedSourceHeadSha: null,
            pullRequestNumber: null,
            pullRequestUrl: null,
            pullRequestState: null,
            configurationOfferedAt: null,
          },
        });
        expect(repository).toMatchObject({ id: switching.existing.id, branchName: BRANCH });
        expect(switching.create).not.toHaveBeenCalled();
        expect(switching.deleteMany).toHaveBeenCalledExactlyOnceWith({
          where: { repositoryId: switching.existing.id },
        });
        expect(switching.closePullRequest).not.toHaveBeenCalled();
      });
    },
  );

  it.effect(
    "can return to the previous PR after starting a fresh branch without auto-closing it",
    () => {
      const switching = scenario();

      return Effect.gen(function* () {
        const current = yield* switching.run;

        expect(current).toMatchObject({ branchName: BRANCH, pullRequestNumber: null });

        const resumed = yield* continueOpenRepository({
          existing: current,
          pullRequest: "1940",
          wrapper: switching.wrapper,
        }).pipe(Effect.provide(switching.layer));
        const active = yield* Ref.get(switching.currentRepository);
        const checkout = switching.calls.filter(({ args }) => args[0] === "checkout").at(-1);

        expect(switching.handedBranch).toHaveBeenCalledExactlyOnceWith({
          orgId: "org-1",
          repositoryId: "123",
          target: { _tag: "PullRequest", number: 1940 },
        });
        expect(switching.findMessages).toHaveBeenCalledExactlyOnceWith({
          where: { conversationId: "conversation-1" },
          select: { content: true },
        });
        expect(checkout?.args).toStrictEqual(["checkout", "-B", PREVIOUS_BRANCH, CURRENT_HEAD]);
        expect(resumed).toMatchObject({
          id: switching.existing.id,
          defaultBranch: "trunk",
          branchName: PREVIOUS_BRANCH,
          branchHanded: true,
          baseSha: CURRENT_HEAD,
          publishedHeadSha: CURRENT_HEAD,
          publishedSourceHeadSha: CURRENT_HEAD,
          pullRequestNumber: 1940,
          pullRequestUrl: switching.existing.pullRequestUrl,
          pullRequestState: "draft",
        });
        expect(active).toStrictEqual(resumed);
        expect(active.branchName).not.toBe(BRANCH);
        expect(switching.update).toHaveBeenCalledTimes(2);
        expect(switching.update).toHaveBeenLastCalledWith({
          where: { id: current.id },
          data: {
            branchName: PREVIOUS_BRANCH,
            branchHanded: true,
            baseSha: CURRENT_HEAD,
            publishedHeadSha: CURRENT_HEAD,
            publishedSourceHeadSha: CURRENT_HEAD,
            pullRequestNumber: 1940,
            pullRequestUrl: switching.existing.pullRequestUrl,
            pullRequestState: "draft",
            configurationOfferedAt: null,
          },
        });
        expect(switching.create).not.toHaveBeenCalled();
        expect(switching.closePullRequest).not.toHaveBeenCalled();
      });
    },
  );

  it.effect("uses a collision suffix when the requested branch already exists locally", () => {
    const switching = scenario({ localBranches: [BRANCH, `${BRANCH}-2`] });

    return Effect.gen(function* () {
      const repository = yield* switching.run;
      const checkout = switching.calls.find(({ command }) => command.includes(" checkout -b"));

      expect(checkout?.command).toBe(
        `git remote set-url origin '${URL}' && git -c core.hooksPath=/dev/null checkout -b '${BRANCH}-3' --no-track '${START_POINT}'`,
      );
      expect(repository).toMatchObject({ branchName: `${BRANCH}-3`, baseSha: DEFAULT_HEAD });
      expect(switching.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ branchName: `${BRANCH}-3` }) }),
      );
    });
  });

  it.effect.each([
    { label: "dirty published work", status: " M src/a.ts\n" },
    { label: "clean unpublished commits", existing: { publishedSourceHeadSha: "older-sha" } },
    {
      label: "an unborn repository before its first publication",
      existing: { baseSha: null, publishedSourceHeadSha: null, pullRequestNumber: null },
      headExitCode: 1,
    },
  ])("rejects $label before fetching or updating", (options) => {
    const switching = scenario(options);

    return Effect.gen(function* () {
      const exit = yield* switching.run.pipe(Effect.exit);

      expect(exit).toMatchObject({
        _tag: "Failure",
        cause: { _tag: "Fail", error: { _tag: "CodingActionableError", code: "BRANCH_REJECTED" } },
      });
      expect(switching.accessRepository).not.toHaveBeenCalled();
      expect(switching.readCredential).not.toHaveBeenCalled();
      expect(switching.calls.some(({ args }) => args[0] === "fetch")).toBe(false);
      expect(switching.update).not.toHaveBeenCalled();
      expect(switching.create).not.toHaveBeenCalled();
      expect(switching.deleteMany).not.toHaveBeenCalled();
      expect(switching.capture).not.toHaveBeenCalled();
    });
  });

  it.effect.each([
    { label: "repository setup", setupRunning: true },
    { label: "foreground commands", foregroundCommands: 1 },
    { label: "unscoped foreground commands", unscopedForegroundCommands: 1 },
  ])("rejects running $label before touching Git", (options) => {
    const switching = scenario(options);

    return Effect.gen(function* () {
      const exit = yield* switching.run.pipe(Effect.exit);

      expect(exit).toMatchObject({
        _tag: "Failure",
        cause: { _tag: "Fail", error: { _tag: "CodingActionableError", code: "BRANCH_REJECTED" } },
      });
      expect(switching.findFirst).toHaveBeenCalledExactlyOnceWith({
        where: { repositoryId: switching.existing.id, kind: "RepositorySetup", state: "Running" },
        select: { id: true },
      });
      expect(switching.count).toHaveBeenCalledExactlyOnceWith({
        where: {
          sandboxId: switching.existing.sandboxId,
          mode: "Foreground",
          state: { in: ["Queued", "Running"] },
          OR: [{ repositoryId: switching.existing.id }, { repositoryId: null }],
        },
      });
      expect(switching.calls).toStrictEqual([]);
      expect(switching.accessRepository).not.toHaveBeenCalled();
      expect(switching.readCredential).not.toHaveBeenCalled();
      expect(switching.update).not.toHaveBeenCalled();
      expect(switching.deleteMany).not.toHaveBeenCalled();
      expect(switching.capture).not.toHaveBeenCalled();
    });
  });

  it.effect.each([
    { label: "fetch", fetchExitCode: 1, credentials: 1 },
    { label: "checkout", checkoutExitCode: 1, credentials: 2 },
  ])("does not update or emit success when $label fails, and revokes credentials", (options) => {
    const switching = scenario(options);

    return Effect.gen(function* () {
      const exit = yield* switching.run.pipe(Effect.exit);

      expect(exit).toMatchObject({
        _tag: "Failure",
        cause: { _tag: "Fail", error: { _tag: "CodingEnvironmentUnavailableError" } },
      });
      expect(switching.update).not.toHaveBeenCalled();
      expect(switching.create).not.toHaveBeenCalled();
      expect(switching.deleteMany).not.toHaveBeenCalled();
      expect(switching.capture).not.toHaveBeenCalled();
      expect(switching.closePullRequest).not.toHaveBeenCalled();
      expect(switching.readCredential).toHaveBeenCalledTimes(options.credentials);
      expect(
        switching.revokeCredential.mock.calls.map(([token]) => Redacted.value(token)),
      ).toStrictEqual(Array.makeBy(options.credentials, () => READ_TOKEN));

      if (options.label === "fetch") {
        expect(switching.calls.some(({ command }) => command.includes(" checkout"))).toBe(false);
      }
    });
  });

  it.effect("restores the previous checkout when updating the repository row fails", () => {
    const switching = scenario({ updateFails: true });

    return Effect.gen(function* () {
      const exit = yield* switching.run.pipe(Effect.exit);
      const repository = yield* Ref.get(switching.currentRepository);
      const head = yield* Ref.get(switching.head);

      expect(exit).toMatchObject({
        _tag: "Failure",
        cause: { _tag: "Fail", error: "RepositoryUpdateFailed" },
      });
      expect(
        switching.calls
          .filter(({ command }) => command.includes(" checkout"))
          .map(({ command }) => command),
      ).toStrictEqual([
        `git remote set-url origin '${URL}' && git -c core.hooksPath=/dev/null checkout -b '${BRANCH}' --no-track '${START_POINT}'`,
        `git -c core.hooksPath=/dev/null checkout '${PREVIOUS_BRANCH}'`,
      ]);
      expect(head).toBe(CURRENT_HEAD);
      expect(repository).toStrictEqual(switching.existing);
      expect(switching.update).toHaveBeenCalledOnce();
      expect(switching.order).not.toContain("commit");
      expect(switching.capture).not.toHaveBeenCalled();
      expect(switching.closePullRequest).not.toHaveBeenCalled();
      expect(
        switching.revokeCredential.mock.calls.map(([token]) => Redacted.value(token)),
      ).toStrictEqual([READ_TOKEN, READ_TOKEN]);
    });
  });

  it.effect(
    "lets the independent claim transaction settle on the new branch after caller interruption",
    () => {
      const switching = scenario({ updatePending: true });

      return Effect.gen(function* () {
        const fiber = yield* switching.run.pipe(Effect.fork);

        yield* Deferred.await(switching.updateStarted);
        expect(yield* Ref.get(switching.head)).toBe(DEFAULT_HEAD);
        expect(yield* Ref.get(switching.currentRepository)).toStrictEqual(switching.existing);
        yield* Fiber.interruptFork(fiber);
        yield* Deferred.succeed(switching.updateReleased, undefined);
        yield* Deferred.await(switching.transactionSettled);
        yield* Fiber.await(fiber);

        expect(yield* Ref.get(switching.head)).toBe(DEFAULT_HEAD);
        expect(yield* Ref.get(switching.currentRepository)).toMatchObject({
          id: switching.existing.id,
          branchName: BRANCH,
          baseSha: DEFAULT_HEAD,
          pullRequestNumber: null,
        });
        expect(
          switching.calls
            .filter(({ command }) => command.includes(" checkout"))
            .map(({ command }) => command),
        ).toStrictEqual([
          `git remote set-url origin '${URL}' && git -c core.hooksPath=/dev/null checkout -b '${BRANCH}' --no-track '${START_POINT}'`,
        ]);
        expect(switching.order).toContain("commit");
        expect(switching.closePullRequest).not.toHaveBeenCalled();
      });
    },
  );

  it.effect.each([true, false])(
    "records branch success after commit with previous_pull_request=%s",
    (previousPullRequest) => {
      const switching = scenario({
        existing: { baseSha: CURRENT_HEAD, pullRequestNumber: previousPullRequest ? 1940 : null },
      });

      return Effect.gen(function* () {
        yield* switching.run;

        expect(switching.forSubject).toHaveBeenCalledExactlyOnceWith(switching.currentUser);
        expect(switching.capture).toHaveBeenCalledExactlyOnceWith("agent_coding_branch_started", {
          conversation_id: "conversation-1",
          repository_id: "123",
          previous_pull_request: previousPullRequest,
        });
        expect(switching.order).toStrictEqual(["update", "commit", "capture"]);
      });
    },
  );

  it.effect.each([
    { label: "typed failure", captureResult: Effect.fail("AnalyticsUnavailable" as const) },
    { label: "defect", captureResult: Effect.die(new Error("Analytics defect")) },
  ])("keeps the switched branch when analytics has a $label", (options) => {
    const switching = scenario(options);

    return Effect.gen(function* () {
      const repository = yield* switching.run;

      expect(repository).toMatchObject({ id: switching.existing.id, branchName: BRANCH });
      expect(switching.update).toHaveBeenCalledOnce();
      expect(switching.capture).toHaveBeenCalledOnce();
      expect(switching.closePullRequest).not.toHaveBeenCalled();
      expect(
        switching.revokeCredential.mock.calls.map(([token]) => Redacted.value(token)),
      ).toStrictEqual([READ_TOKEN, READ_TOKEN]);
    });
  });

  it.effect("revokes the read credential if fetching is interrupted", () => {
    const switching = scenario({ fetchHangs: true });

    return Effect.gen(function* () {
      const fiber = yield* switching.run.pipe(Effect.fork);

      yield* Deferred.await(switching.fetchStarted);
      yield* Fiber.interrupt(fiber);

      expect(
        switching.revokeCredential.mock.calls.map(([token]) => Redacted.value(token)),
      ).toStrictEqual([READ_TOKEN]);
      expect(switching.update).not.toHaveBeenCalled();
      expect(switching.deleteMany).not.toHaveBeenCalled();
      expect(switching.capture).not.toHaveBeenCalled();
    });
  });
});
