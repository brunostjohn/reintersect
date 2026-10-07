import type { MemberAgentConversationCodingRepository } from "@reintersect/database";
import type { VercelSandboxInstance } from "@reintersect/effect/services";
import type { RepositoryAccess } from "./codingWorkspaceRepositoryClone";
import { Buffer } from "node:buffer";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { Array, Deferred, Effect, Fiber, FiberId, Layer, Option, Redacted, Ref } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { GithubCoding } from "#services/githubCoding";
import {
  claimHandedBranch,
  handedTarget,
  resolveRepositoryClaim,
  switchToHandedBranch,
} from "./codingWorkspaceHandedBranch";

const FULL_NAME = "acme/widget";
const URL = "https://github.com/acme/widget.git";
const BRANCH = "reintersect/agent-panel-review-tab";
const READ_TOKEN = "ghs_read_token";
const READ_HEADER = `Authorization: Basic ${Buffer.from(`x-access-token:${READ_TOKEN}`).toString("base64")}`;

const access = {
  repository: {
    repositoryId: "123",
    owner: "acme",
    name: "widget",
    fullName: FULL_NAME,
    defaultBranch: "main",
    private: true,
  },
  accessToken: "installation-token",
  installationId: "installation-1",
} as unknown as RepositoryAccess;

const handedPullRequest = {
  number: 1940,
  html_url: "https://github.com/acme/widget/pull/1940",
  draft: true,
  state: "open",
  merged: false,
  title: "Agent panel review tab",
  head: { ref: BRANCH, sha: "tip-sha" },
  base: { ref: "main" },
};

interface SandboxCall {
  readonly command: string;
  readonly args: ReadonlyArray<string>;
  readonly environment?: Readonly<Record<string, string>>;
}

interface GitSandboxOptions {
  readonly status?: string;
  readonly fetchExitCode?: number;
  readonly fetchHangs?: boolean;
  readonly connected?: ReadonlyArray<boolean>;
}

const exitCodeOf = (succeeded: boolean) => (succeeded ? 0 : 1);

const gitSandbox = (calls: Array<SandboxCall>, options: GitSandboxOptions = {}) => {
  const connected = Ref.unsafeMake(options.connected ?? []);
  const fetchStarted = Deferred.unsafeMake<void>(FiberId.none);
  const answer = (exitCode: number, stdout = "") =>
    Effect.succeed({
      commandId: "command",
      exitCode,
      output: exitCode === 0 ? stdout : "fatal: couldn't find remote ref",
      stderr: "",
      stdout,
    });
  const mergeBase = Ref.modify(connected, (answers) => [
    exitCodeOf(answers[0] ?? true),
    answers.slice(1),
  ]);

  const sandbox = {
    executeCommand: ({
      command,
      environment,
    }: {
      readonly command: string;
      readonly environment?: Readonly<Record<string, string>>;
    }) =>
      Effect.suspend(() => {
        calls.push({ command, args: [], environment });

        return answer(0, command.includes("git status") ? (options.status ?? "") : "tip-sha\n");
      }),
    runCommand: ({
      command,
      args = [],
      environment,
    }: {
      readonly command: string;
      readonly args?: ReadonlyArray<string>;
      readonly environment?: Readonly<Record<string, string>>;
    }) =>
      Effect.suspend(() => {
        calls.push({ command, args, environment });

        if (args[0] === "fetch" && options.fetchHangs === true) {
          return Deferred.succeed(fetchStarted, undefined).pipe(Effect.zipRight(Effect.never));
        }
        if (args[0] === "fetch") return answer(options.fetchExitCode ?? 0);
        if (args[0] === "merge-base") return mergeBase.pipe(Effect.flatMap((code) => answer(code)));

        return answer(0);
      }),
  } as unknown as VercelSandboxInstance;

  return { sandbox, fetchStarted };
};

const configuredValue = (environment: Readonly<Record<string, string>> | undefined, key: string) =>
  Array.findLast(
    Array.makeBy(Number(environment?.GIT_CONFIG_COUNT ?? 0), (index) => index),
    (index) => environment?.[`GIT_CONFIG_KEY_${index}`] === key,
  ).pipe(Option.map((index) => environment?.[`GIT_CONFIG_VALUE_${index}`] ?? ""));

interface Recorded {
  readonly writes: Array<Record<string, unknown>>;
  readonly minted: Array<Record<string, unknown>>;
  readonly revoked: Array<string>;
}

const recorded = (): Recorded => ({ writes: [], minted: [], revoked: [] });

const claimLayer = ({ writes, minted, revoked }: Recorded) =>
  Layer.mergeAll(
    Layer.succeed(PrismaService, {
      memberAgentConversationCodingRepository: {
        create: ({ data }: { readonly data: Record<string, unknown> }) =>
          Effect.sync(() => {
            writes.push(data);

            return data;
          }),
        update: ({ data }: { readonly data: Record<string, unknown> }) =>
          Effect.sync(() => {
            writes.push(data);

            return data;
          }),
      },
    } as unknown as PrismaService),
    Layer.succeed(GithubCoding, {
      readCredential: (input: Record<string, unknown>) =>
        Effect.sync(() => {
          minted.push(input);

          return { token: Redacted.make(READ_TOKEN) };
        }),
      revokeCredential: (token: Redacted.Redacted<string>) =>
        Effect.sync(() => {
          revoked.push(Redacted.value(token));
        }),
    } as unknown as GithubCoding),
  );

const claim = (wrapper: VercelSandboxInstance) =>
  claimHandedBranch({
    access,
    handed: { branch: BRANCH, tip: "tip-sha", pullRequest: Option.some(handedPullRequest) },
    localPath: "/reintersect/sandbox/repositories/acme-widget",
    wrapper,
    bypassCache: false,
    sandboxId: "sandbox-row",
  });

const fetches = (calls: ReadonlyArray<SandboxCall>) =>
  calls.filter(({ args }) => args[0] === "fetch");

describe("handedTarget", () => {
  const target = (input: { readonly continueBranch?: string; readonly pullRequest?: string }) =>
    handedTarget({ fullName: FULL_NAME, ...input });

  it.effect("reads a branch, a pull request number, and a link to this repository", () =>
    Effect.gen(function* () {
      expect(yield* target({})).toStrictEqual(Option.none());
      expect(yield* target({ continueBranch: "feature/search" })).toStrictEqual(
        Option.some({ _tag: "Branch", branch: "feature/search" }),
      );
      expect(yield* target({ pullRequest: "1940" })).toStrictEqual(
        Option.some({ _tag: "PullRequest", number: 1940 }),
      );
      expect(yield* target({ pullRequest: "#1940" })).toStrictEqual(
        Option.some({ _tag: "PullRequest", number: 1940 }),
      );
      expect(
        yield* target({ pullRequest: "https://github.com/Acme/Widget/pull/1940/files" }),
      ).toStrictEqual(Option.some({ _tag: "PullRequest", number: 1940 }));
    }),
  );

  it.effect("refuses a link to another repository, junk, or both choices at once", () =>
    Effect.gen(function* () {
      const elsewhere = yield* target({
        pullRequest: "https://github.com/other/repo/pull/1",
      }).pipe(Effect.flip);
      const junk = yield* target({ pullRequest: "the review one" }).pipe(Effect.flip);
      const both = yield* target({ continueBranch: "feature/search", pullRequest: "1" }).pipe(
        Effect.flip,
      );

      expect(elsewhere).toMatchObject({ code: "BRANCH_REJECTED" });
      expect(junk).toMatchObject({ code: "BRANCH_REJECTED" });
      expect(both).toMatchObject({ message: "Pass continueBranch or pullRequest, not both." });
    }),
  );
});

describe("claimHandedBranch", () => {
  it.effect("fetches under a read-only token scoped to the repository URL, then checks out", () => {
    const calls: Array<SandboxCall> = [];
    const record = recorded();

    return Effect.gen(function* () {
      yield* claim(gitSandbox(calls).sandbox);

      const [fetched] = fetches(calls);
      const checkout = calls.find(({ args }) => args[0] === "checkout");

      expect(record.minted).toStrictEqual([
        { installationId: "installation-1", repositoryId: "123" },
      ]);
      expect(record.revoked).toStrictEqual([READ_TOKEN]);
      expect(fetched?.command).toBe("/usr/bin/git");
      expect(fetched?.args).toStrictEqual([
        "fetch",
        "--no-tags",
        "--recurse-submodules=no",
        "--no-auto-maintenance",
        "--depth=200",
        URL,
        `+refs/heads/${BRANCH}:refs/remotes/origin/${BRANCH}`,
        "+refs/heads/main:refs/remotes/origin/main",
      ]);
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
      expect(checkout?.args).toStrictEqual(["checkout", "-B", BRANCH, "tip-sha"]);
      expect(checkout?.environment).toBeUndefined();
      expect(calls.map(({ args }) => args.join(" "))).toContain(
        `config --add remote.origin.fetch +refs/heads/${BRANCH}:refs/remotes/origin/${BRANCH}`,
      );
      expect(record.writes).toMatchObject([
        {
          branchName: BRANCH,
          branchHanded: true,
          baseSha: "tip-sha",
          publishedHeadSha: "tip-sha",
          publishedSourceHeadSha: "tip-sha",
          pullRequestNumber: 1940,
          pullRequestUrl: "https://github.com/acme/widget/pull/1940",
          pullRequestState: "draft",
        },
      ]);
    }).pipe(Effect.provide(claimLayer(record)));
  });

  it.effect("keeps every credential away from commands that can run the repository's hooks", () => {
    const calls: Array<SandboxCall> = [];
    const record = recorded();

    return Effect.gen(function* () {
      yield* claim(gitSandbox(calls).sandbox);

      const credentialed = calls.filter(({ environment }) =>
        Object.values(environment ?? {}).some((value) => value.includes(READ_HEADER)),
      );

      expect(credentialed.map(({ args }) => args[0])).toStrictEqual(["fetch"]);
      expect(
        credentialed.every(
          ({ environment }) =>
            Option.getOrNull(configuredValue(environment, "core.hooksPath")) === "/dev/null",
        ),
      ).toBe(true);
    }).pipe(Effect.provide(claimLayer(record)));
  });

  it.effect("deepens the history until the branch meets the default branch", () => {
    const calls: Array<SandboxCall> = [];
    const record = recorded();

    return Effect.gen(function* () {
      yield* claim(gitSandbox(calls, { connected: [false, true] }).sandbox);

      expect(fetches(calls).map(({ args }) => args[4])).toStrictEqual([
        "--depth=200",
        "--deepen=1000",
      ]);
      expect(record.revoked).toStrictEqual([READ_TOKEN]);
    }).pipe(Effect.provide(claimLayer(record)));
  });

  it.effect("revokes the token and claims nothing when the fetch fails", () => {
    const calls: Array<SandboxCall> = [];
    const record = recorded();

    return Effect.gen(function* () {
      const error = yield* claim(gitSandbox(calls, { fetchExitCode: 128 }).sandbox).pipe(
        Effect.flip,
      );

      expect(error).toMatchObject({
        _tag: "CodingEnvironmentUnavailableError",
        message: expect.stringContaining(`couldn't fetch ${BRANCH}`),
      });
      expect(record.revoked).toStrictEqual([READ_TOKEN]);
      expect(calls.some(({ args }) => args[0] === "checkout")).toBe(false);
      expect(record.writes).toStrictEqual([]);
    }).pipe(Effect.provide(claimLayer(record)));
  });

  it.effect("revokes the token when the fetch is interrupted", () => {
    const calls: Array<SandboxCall> = [];
    const record = recorded();
    const { sandbox, fetchStarted } = gitSandbox(calls, { fetchHangs: true });

    return Effect.gen(function* () {
      const fiber = yield* Effect.fork(claim(sandbox));

      yield* Deferred.await(fetchStarted);
      yield* Fiber.interrupt(fiber);

      expect(record.revoked).toStrictEqual([READ_TOKEN]);
      expect(record.writes).toStrictEqual([]);
    }).pipe(Effect.provide(claimLayer(record)));
  });
});

describe("switchToHandedBranch", () => {
  const existing = {
    id: "repository-row",
    localPath: "/reintersect/sandbox/repositories/acme-widget",
    branchName: "reintersect/agent-panel-review-tab-2",
    baseSha: "base-sha",
    publishedSourceHeadSha: "published-sha",
    pullRequestNumber: 1944,
    pullRequestState: "draft",
  } as unknown as MemberAgentConversationCodingRepository;
  const switching = (wrapper: VercelSandboxInstance, repository = existing) =>
    switchToHandedBranch({
      access,
      existing: repository,
      handed: { branch: "feature/search", tip: "search-tip", pullRequest: Option.none() },
      localPath: "/reintersect/sandbox/repositories/acme-widget",
      wrapper,
    });

  it.effect("refuses while the current branch has unpublished work", () => {
    const calls: Array<SandboxCall> = [];
    const record = recorded();

    return Effect.gen(function* () {
      const error = yield* switching(gitSandbox(calls, { status: " M src/a.ts\n" }).sandbox).pipe(
        Effect.flip,
      );

      expect(error).toMatchObject({ code: "BRANCH_REJECTED" });
      expect(fetches(calls)).toStrictEqual([]);
      expect(record.minted).toStrictEqual([]);
      expect(record.writes).toStrictEqual([]);
    }).pipe(Effect.provide(claimLayer(record)));
  });

  it.effect("moves a clean, published checkout onto the handed branch", () => {
    const calls: Array<SandboxCall> = [];
    const record = recorded();

    return Effect.gen(function* () {
      yield* switching(gitSandbox(calls).sandbox, {
        ...existing,
        publishedSourceHeadSha: "tip-sha",
      });

      expect(record.writes).toMatchObject([
        {
          branchName: "feature/search",
          branchHanded: true,
          baseSha: "search-tip",
          pullRequestNumber: null,
        },
      ]);
      expect(record.revoked).toStrictEqual([READ_TOKEN]);
    }).pipe(Effect.provide(claimLayer(record)));
  });
});

describe("resolveRepositoryClaim", () => {
  const paragraph = (text: string) => ({
    content: {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text }] }],
    },
  });

  interface ResolveLayerOptions {
    readonly messages: ReadonlyArray<string>;
    readonly branch: string;
    readonly pullRequest?: typeof handedPullRequest;
  }

  const resolveLayer = ({ messages, branch, pullRequest }: ResolveLayerOptions) =>
    Layer.mergeAll(
      Layer.succeed(GithubCoding, {
        accessRepository: () => Effect.succeed(access),
        handedBranch: () =>
          Effect.succeed({
            access,
            branch,
            tip: "tip-sha",
            pullRequest: Option.fromNullable(pullRequest),
          }),
      } as unknown as GithubCoding),
      Layer.succeed(PrismaService, {
        memberAgentConversationUserMessage: {
          findMany: () => Effect.succeed(Array.map(messages, paragraph)),
        },
      } as unknown as PrismaService),
      Layer.succeed(CurrentUser, { memberId: "member-1", orgId: "org-1", userId: "user-1" }),
      Layer.succeed(CodingConversationContext, { conversationId: "conversation-1" }),
    );

  it.effect("continues a branch a person named in this conversation", () =>
    Effect.gen(function* () {
      const resolved = yield* resolveRepositoryClaim({
        repositoryId: "123",
        continueBranch: "feature/search",
      });

      expect(Option.map(resolved.handed, ({ branch }) => branch)).toStrictEqual(
        Option.some("feature/search"),
      );
    }).pipe(
      Effect.provide(
        resolveLayer({
          messages: ["Hi", "Please pick up `feature/search` and fix the flaky test."],
          branch: "feature/search",
        }),
      ),
    ),
  );

  it.effect("refuses a branch nobody named, even inside a longer branch name", () =>
    Effect.gen(function* () {
      const error = yield* resolveRepositoryClaim({
        repositoryId: "123",
        continueBranch: "feature/search",
      }).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "CodingActionableError",
        code: "BRANCH_REJECTED",
        message: expect.stringContaining("No one in this conversation named feature/search"),
        suggestedRecovery: expect.stringContaining("Ask the person"),
      });
    }).pipe(
      Effect.provide(
        resolveLayer({
          messages: ["Look at feature/search-v2 and old/feature/search when you can."],
          branch: "feature/search",
        }),
      ),
    ),
  );

  it.effect.each([
    "Can you continue https://github.com/acme/widget/pull/1940 please?",
    "Pick up #1940.",
    "Finish PR 1940 for me.",
    `Rebase ${BRANCH} onto main.`,
  ])("continues a pull request a person named: %s", (message) =>
    Effect.gen(function* () {
      const resolved = yield* resolveRepositoryClaim({ repositoryId: "123", pullRequest: "1940" });

      expect(Option.isSome(resolved.handed)).toBe(true);
    }).pipe(
      Effect.provide(
        resolveLayer({ messages: [message], branch: BRANCH, pullRequest: handedPullRequest }),
      ),
    ),
  );

  it.effect("refuses a pull request nobody named", () =>
    Effect.gen(function* () {
      const error = yield* resolveRepositoryClaim({
        repositoryId: "123",
        pullRequest: "1940",
      }).pipe(Effect.flip);

      expect(error).toMatchObject({
        code: "BRANCH_REJECTED",
        message: expect.stringContaining("pull request #1940"),
      });
    }).pipe(
      Effect.provide(
        resolveLayer({
          messages: ["Close #19401 and look at github.com/acme/widget/pull/19400."],
          branch: BRANCH,
          pullRequest: handedPullRequest,
        }),
      ),
    ),
  );
});
