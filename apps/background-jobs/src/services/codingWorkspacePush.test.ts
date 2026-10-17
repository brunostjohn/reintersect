import type { HarnessV1RequestTransformation } from "@ai-sdk/harness";
import type { HarnessSandboxSession, VercelSandboxInstance } from "@reintersect/effect/services";
import { Buffer } from "node:buffer";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService, CurrentUser } from "@reintersect/effect/services";
import { S3TestLayer } from "@reintersect/effect/test";
import { Array, Deferred, Effect, Fiber, FiberId, Layer, Option, Redacted, Ref } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { CodingGithubUnavailableError, CodingProtectedBranchError } from "#ai/tools/coding/errors";
import { GithubCoding } from "#services/githubCoding";
import { pushClaimedBranch } from "./codingWorkspacePush";

const BRANCH = "reintersect/fix-command-streaming";
const PUSH_URL = "https://github.com/acme/widget.git";
const BOT = {
  name: "Reintersect Agent",
  email: "515151+reintersect-dev[bot]@users.noreply.github.com",
};
const ADA = { name: "Ada Lovelace", email: "ada@example.com" };
const GRACE = { name: "Grace Hopper", email: "grace@example.com" };
const PUSH_TOKEN = "ghs_push_token";
const READ_TOKEN = "ghs_read_token";

const MODEL_RULE = {
  match: {
    host: "api.anthropic.com",
    headers: [{ key: { exact: "authorization" }, value: { exact: "Bearer aisdkhc_model" } }],
  },
  transform: { headers: { authorization: "Bearer model-token" } },
};

const basic = (secret: string) =>
  `Basic ${Buffer.from(`x-access-token:${secret}`).toString("base64")}`;

interface GitReply {
  readonly exitCode?: number;
  readonly stdout?: string;
}

interface GitCall {
  readonly command: string;
  readonly args: ReadonlyArray<string>;
  readonly environment?: Readonly<Record<string, string>>;
  readonly timeoutMs?: number;
}

interface CommitRecordOptions {
  readonly sha: string;
  readonly author?: typeof ADA;
  readonly committer?: typeof BOT;
  readonly message?: string;
}

const commitRecord = ({
  sha,
  author = ADA,
  committer = BOT,
  message = `fix(agent): keep output visible\n\nCo-authored-by: ${BOT.name} <${BOT.email}>`,
}: CommitRecordOptions) =>
  [
    sha,
    "parent-sha",
    author.name,
    author.email,
    "2026-10-06T10:00:00Z",
    committer.name,
    committer.email,
    "2026-10-06T10:00:01Z",
    `${message}\n`,
  ].join("\0");

const configuredValue = (environment: Readonly<Record<string, string>> | undefined, key: string) =>
  Array.findLast(
    Array.makeBy(Number(environment?.GIT_CONFIG_COUNT ?? 0), (index) => index),
    (index) => environment?.[`GIT_CONFIG_KEY_${index}`] === key,
  ).pipe(Option.map((index) => environment?.[`GIT_CONFIG_VALUE_${index}`] ?? ""));

interface ScenarioOptions {
  readonly remoteHead?: string;
  readonly publishedHeadSha?: string | null;
  readonly present?: ReadonlyArray<string>;
  readonly ancestor?: boolean;
  readonly commits?: ReadonlyArray<CommitRecordOptions>;
  readonly workflowFiles?: string;
  readonly addedFiles?: string;
  readonly upstreamPatches?: string;
  readonly rewrittenPatches?: string;
  readonly push?: GitReply | "hang";
  readonly target?: Effect.Effect<never, CodingProtectedBranchError>;
  readonly base?: string;
  readonly baseHead?: string;
  readonly handed?: boolean;
  readonly autoPublished?: boolean;
  readonly freshSession?: boolean;
  readonly ruleInstallFails?: boolean;
  readonly revokeFails?: boolean;
}

const shasBetween = (args: ReadonlyArray<string>, after: string) =>
  args.slice(args.indexOf(after) + 1).filter((arg) => arg !== "--");

const scenario = (options: ScenarioOptions = {}) => {
  const calls: Array<GitCall> = [];
  const added: Array<HarnessV1RequestTransformation> = [MODEL_RULE];
  const withdrawn: Array<HarnessV1RequestTransformation> = [];
  const withdrawals = Ref.unsafeMake(0);
  const targets: Array<Record<string, unknown>> = [];
  const events: Array<{ readonly event: string; readonly properties: Record<string, unknown> }> =
    [];
  const credentials: Array<Record<string, unknown>> = [];
  const readCredentials: Array<Record<string, unknown>> = [];
  const revoked: Array<string> = [];
  const freshSessions: Array<string> = [];
  const pushStarted = Deferred.unsafeMake<void>(FiberId.none);
  const remoteHead = Option.fromNullable(options.remoteHead);
  const baseHead = Option.fromNullable(options.baseHead);
  const available = new Set(
    options.present ?? [
      "base-sha",
      "default-sha",
      ...Option.toArray(baseHead),
      ...Option.toArray(remoteHead),
    ],
  );

  const replies: ReadonlyArray<readonly [string, (args: ReadonlyArray<string>) => GitReply]> = [
    ["rev-parse", () => ({ stdout: "head-sha\n" })],
    ["config --get-all", () => ({ stdout: "+refs/heads/main:refs/remotes/origin/main\n" })],
    [
      "rev-list --no-walk",
      (args) => ({
        stdout: `${shasBetween(args, "--ignore-missing")
          .filter((sha) => available.has(sha))
          .join("\n")}\n`,
      }),
    ],
    ["merge-base", () => ({ exitCode: options.ancestor === false ? 1 : 0 })],
    ["log -z --diff-filter=A", () => ({ stdout: options.addedFiles ?? "" })],
    [
      "log -z",
      () => ({
        stdout: (options.commits ?? [{ sha: "new-sha" }])
          .map((record) => `${commitRecord(record)}\0`)
          .join(""),
      }),
    ],
    ["diff --name-only", () => ({ stdout: options.workflowFiles ?? "" })],
    [
      "fetch",
      (args) => {
        for (const sha of shasBetween(args, PUSH_URL)) available.add(sha);

        return {};
      },
    ],
    [
      "-c",
      (args) => ({
        stdout: (args[1] ?? "").includes("--no-walk=unsorted")
          ? (options.rewrittenPatches ?? "")
          : (options.upstreamPatches ?? ""),
      }),
    ],
  ];
  const route = (args: ReadonlyArray<string>): GitReply =>
    replies.find(([prefix]) => args.join(" ").startsWith(prefix))?.[1](args) ?? {};
  const reply = (args: ReadonlyArray<string>) => {
    const answered = route(args);
    const stdout = answered.stdout ?? "";

    return {
      commandId: `command-${calls.length}`,
      exitCode: answered.exitCode ?? 0,
      output: stdout,
      stderr: "",
      stdout,
    };
  };

  const rules = {
    installedTransformations: Effect.succeed(added),
    reissueCredential: () => Effect.void,
    withdrawRequestTransformations: (
      predicate: (rule: HarnessV1RequestTransformation) => boolean,
    ) =>
      Ref.update(withdrawals, (count) => count + 1).pipe(
        Effect.zipRight(
          Effect.sync(() => {
            withdrawn.push(...added.filter(predicate));
          }),
        ),
      ),
    session: {
      addRequestTransformations: (
        transformations: ReadonlyArray<HarnessV1RequestTransformation>,
      ) => {
        if (options.ruleInstallFails === true) {
          return Promise.reject(new Error("the network policy refused the rule"));
        }
        added.push(...transformations);

        return Promise.resolve();
      },
    },
  } as unknown as HarnessSandboxSession;

  const sandbox = {
    runCommand: ({
      command,
      args = [],
      environment,
      timeoutMs,
    }: {
      readonly command: string;
      readonly args?: ReadonlyArray<string>;
      readonly environment?: Readonly<Record<string, string>>;
      readonly timeoutMs?: number;
    }) =>
      Effect.suspend(() => {
        const push = args[0] === "push" ? options.push : undefined;

        calls.push({ command, args, environment, timeoutMs });

        if (push === "hang") {
          return Deferred.succeed(pushStarted, undefined).pipe(Effect.zipRight(Effect.never));
        }

        return Effect.succeed(
          push === undefined
            ? reply(args)
            : {
                commandId: "push",
                exitCode: push.exitCode ?? 0,
                output: push.stdout ?? "",
                stderr: "",
                stdout: push.stdout ?? "",
              },
        );
      }),
    harnessSession: ({ credential }: { readonly credential: Redacted.Redacted<string> }) =>
      Effect.sync(() => {
        freshSessions.push(Redacted.value(credential));

        return rules;
      }),
  } as unknown as VercelSandboxInstance;

  const layer = Layer.mergeAll(
    Layer.succeed(GithubCoding, {
      pushTarget: (input: Record<string, unknown>) =>
        Effect.sync(() => targets.push(input)).pipe(
          Effect.zipRight(
            options.target ??
              Effect.succeed({
                repository: {
                  repositoryId: "123",
                  owner: "acme",
                  name: "widget",
                  fullName: "acme/widget",
                  defaultBranch: "main",
                  private: true,
                },
                installationId: "installation-1",
                remoteHead,
                baseHead,
              }),
          ),
        ),
      pushCredential: (input: Record<string, unknown>) =>
        Effect.sync(() => {
          credentials.push(input);

          return { token: Redacted.make(PUSH_TOKEN) };
        }),
      readCredential: (input: Record<string, unknown>) =>
        Effect.sync(() => {
          readCredentials.push(input);

          return { token: Redacted.make(READ_TOKEN) };
        }),
      revokeCredential: (token: Redacted.Redacted<string>) =>
        Effect.sync(() => {
          revoked.push(Redacted.value(token));
        }).pipe(
          Effect.zipRight(
            options.revokeFails === true
              ? Effect.fail(
                  new CodingGithubUnavailableError({
                    operation: "revoke the credential for this repository",
                    message: "GitHub couldn't revoke the credential for this repository.",
                  }),
                )
              : Effect.void,
          ),
        ),
      agentIdentity: () => Effect.succeed(BOT),
    } as unknown as GithubCoding),
    Layer.succeed(PrismaService, {
      memberAgentConversation: {
        findFirst: () => Effect.succeed({ id: "conversation-1", memberId: "member-1" }),
      },
      member: {
        findMany: () =>
          Effect.succeed([
            {
              id: "member-1",
              userId: "user-1",
              user: { name: ADA.name, email: ADA.email, image: null },
              integrationConnections: [],
            },
          ]),
      },
    } as unknown as PrismaService),
    Layer.succeed(CurrentUser, { memberId: "member-1", orgId: "org-1", userId: "user-1" }),
    Layer.succeed(CodingConversationContext, {
      conversationId: "conversation-1",
      ...(options.freshSession !== true && {
        pushRules: Ref.unsafeMake(Option.some(rules)),
      }),
    }),
    Layer.succeed(AnalyticsService, {
      forSubject: () => ({
        capture: (event: string, properties: Record<string, unknown>) =>
          Effect.sync(() => {
            events.push({ event, properties });
          }),
      }),
    } as unknown as AnalyticsService),
    S3TestLayer,
  );

  const run = pushClaimedBranch({
    sandbox,
    repo: {
      githubRepositoryId: "123",
      localPath: "/reintersect/sandbox/repositories/acme-widget",
      branchName: BRANCH,
      branchHanded: options.handed ?? false,
      baseSha: "base-sha",
      publishedHeadSha: options.publishedHeadSha === undefined ? null : options.publishedHeadSha,
    },
    defaultHeadSha: "default-sha",
    base: Option.fromNullable(options.base),
    autoPublished: options.autoPublished ?? false,
  }).pipe(Effect.provide(layer));

  const pushCall = () => calls.find(({ args }) => args[0] === "push");

  return {
    run,
    calls,
    added,
    withdrawn,
    withdrawals,
    credentials,
    readCredentials,
    revoked,
    freshSessions,
    pushStarted,
    pushCall,
    targets,
    events,
  };
};

describe("pushClaimedBranch", () => {
  it.effect("pushes the checked head to the claimed branch with GitHub's tip as the lease", () => {
    const pushing = scenario({ remoteHead: "remote-sha", publishedHeadSha: "remote-sha" });

    return Effect.gen(function* () {
      const outcome = yield* pushing.run;

      expect(outcome).toMatchObject({
        branch: BRANCH,
        headSha: "head-sha",
        pushed: true,
        adopted: false,
      });
      expect(outcome.commits.map(({ sha }) => sha)).toStrictEqual(["new-sha"]);
      expect(pushing.pushCall()?.args).toStrictEqual([
        "push",
        "--no-verify",
        "--no-follow-tags",
        "--recurse-submodules=no",
        "--porcelain",
        `--force-with-lease=refs/heads/${BRANCH}:remote-sha`,
        "https://github.com/acme/widget.git",
        `head-sha:refs/heads/${BRANCH}`,
      ]);
      expect(pushing.pushCall()?.command).toBe("/usr/bin/git");
      expect(
        pushing.calls.find(({ args }) => args[0] === "log" && args[1] === "-z")?.args,
      ).toStrictEqual([
        "log",
        "-z",
        "--reverse",
        expect.stringMatching(/^--format=/u),
        "head-sha",
        "--not",
        "base-sha",
        "default-sha",
        "remote-sha",
        "--",
      ]);
      expect(pushing.calls.map(({ args }) => args.join(" "))).toContain(
        `update-ref refs/remotes/origin/${BRANCH} head-sha`,
      );
    });
  });

  it.effect("checks attribution against GitHub's tips, not refs the sandbox can write", () => {
    const pushing = scenario({ remoteHead: "remote-sha", publishedHeadSha: "remote-sha" });

    return Effect.gen(function* () {
      yield* pushing.run;

      const logged = pushing.calls.filter(({ args }) => args[0] === "log");

      expect(logged.length).toBeGreaterThan(0);
      expect(logged.flatMap(({ args }) => args)).not.toContain("--remotes=origin");
    });
  });

  it.effect("fetches the default branch tip GitHub reported before deciding what is new", () => {
    const pushing = scenario({ present: ["base-sha"] });

    return Effect.gen(function* () {
      yield* pushing.run;

      const fetched = pushing.calls.find(({ args }) => args[0] === "fetch");

      expect(pushing.readCredentials).toStrictEqual([
        { installationId: "installation-1", repositoryId: "123" },
      ]);
      expect(fetched?.command).toBe("/usr/bin/git");
      expect(fetched?.args).toEqual(expect.arrayContaining([PUSH_URL, "default-sha"]));
      expect(configuredValue(fetched?.environment, "core.hooksPath")).toStrictEqual(
        Option.some("/dev/null"),
      );
      expect(
        pushing.calls.find(({ args }) => args[0] === "log" && args[1] === "-z")?.args,
      ).toContain("default-sha");
      expect(pushing.revoked).toStrictEqual([READ_TOKEN, PUSH_TOKEN]);
    });
  });

  it.effect("records the claimed branch so git fetch keeps origin up to date", () => {
    const pushing = scenario({ remoteHead: "remote-sha", publishedHeadSha: "remote-sha" });

    return Effect.gen(function* () {
      yield* pushing.run;

      expect(pushing.calls.map(({ args }) => args.join(" "))).toEqual(
        expect.arrayContaining([
          `config --add remote.origin.fetch +refs/heads/${BRANCH}:refs/remotes/origin/${BRANCH}`,
          `update-ref refs/remotes/origin/${BRANCH} remote-sha`,
        ]),
      );
    });
  });

  it.effect("creates a branch GitHub doesn't have yet with an empty lease", () => {
    const pushing = scenario();

    return Effect.gen(function* () {
      yield* pushing.run;

      expect(pushing.pushCall()?.args).toContain(`--force-with-lease=refs/heads/${BRANCH}:`);
      expect(pushing.calls.map(({ args }) => args.join(" "))).toContain(
        `update-ref -d refs/remotes/origin/${BRANCH}`,
      );
    });
  });

  it.effect("adopts a branch someone moved when the local head builds on it", () => {
    const pushing = scenario({ remoteHead: "moved-sha", publishedHeadSha: "published-sha" });

    return Effect.gen(function* () {
      const outcome = yield* pushing.run;

      expect(outcome).toMatchObject({ pushed: true, adopted: true });
      expect(pushing.pushCall()?.args).toContain(
        `--force-with-lease=refs/heads/${BRANCH}:moved-sha`,
      );
    });
  });

  it.effect("refuses a moved branch the local head doesn't build on, before any credential", () => {
    const pushing = scenario({
      remoteHead: "moved-sha",
      publishedHeadSha: "published-sha",
      ancestor: false,
    });

    return Effect.gen(function* () {
      const error = yield* pushing.run.pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "CodingActionableError",
        code: "BRANCH_MOVED",
        suggestedRecovery: expect.stringContaining(`origin/${BRANCH}`),
      });
      expect(pushing.credentials).toStrictEqual([]);
      expect(pushing.pushCall()).toBeUndefined();
    });
  });

  it.effect("refuses a moved branch whose tip the coding environment never fetched", () => {
    const pushing = scenario({
      remoteHead: "moved-sha",
      publishedHeadSha: "published-sha",
      present: ["base-sha", "default-sha"],
    });

    return Effect.gen(function* () {
      const error = yield* pushing.run.pipe(Effect.flip);

      expect(error).toMatchObject({ code: "BRANCH_MOVED" });
      expect(pushing.calls.some(({ args }) => args[0] === "merge-base")).toBe(false);
      expect(pushing.credentials).toStrictEqual([]);
    });
  });

  it.effect("records a branch GitHub already holds at the local head without pushing", () => {
    const pushing = scenario({ remoteHead: "head-sha", publishedHeadSha: "published-sha" });

    return Effect.gen(function* () {
      const outcome = yield* pushing.run;

      expect(outcome).toMatchObject({ pushed: false, adopted: true, commits: [] });
      expect(pushing.credentials).toStrictEqual([]);
      expect(pushing.pushCall()).toBeUndefined();
    });
  });

  it.effect("rejects bot-authored and trailer-less commits before minting a credential", () => {
    const pushing = scenario({
      commits: [
        { sha: "a".repeat(40), author: BOT },
        { sha: "b".repeat(40), message: "fix(agent): commit from the shell" },
      ],
    });

    return Effect.gen(function* () {
      const error = yield* pushing.run.pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "CodingActionableError",
        code: "COMMIT_ATTRIBUTION_MISSING",
        context: expect.stringMatching(/aaaaaaaaaaaa[\s\S]*bbbbbbbbbbbb/u),
      });
      expect(pushing.credentials).toStrictEqual([]);
      expect(pushing.pushCall()).toBeUndefined();
    });
  });

  it.effect("asks for the workflows permission only when the push touches workflow files", () => {
    const plain = scenario();
    const workflow = scenario({ workflowFiles: ".github/workflows/ci.yml\n" });

    return Effect.gen(function* () {
      yield* plain.run;
      yield* workflow.run;

      expect(plain.credentials).toStrictEqual([
        { installationId: "installation-1", repositoryId: "123", workflows: false },
      ]);
      expect(workflow.credentials).toStrictEqual([
        { installationId: "installation-1", repositoryId: "123", workflows: true },
      ]);
    });
  });

  it.effect("brokers the token under a one-shot placeholder, then revokes and withdraws it", () => {
    const pushing = scenario();

    return Effect.gen(function* () {
      yield* pushing.run;

      const header = Option.getOrElse(
        configuredValue(pushing.pushCall()?.environment, `http.${PUSH_URL}.extraheader`),
        () => "",
      );
      const [, installed] = pushing.added;
      const matched = installed?.match.headers?.[0]?.value;

      expect(pushing.added).toHaveLength(2);
      expect(header.startsWith("Authorization: Basic ")).toBe(true);
      expect(header).not.toContain(PUSH_TOKEN);
      expect(matched).toStrictEqual({ exact: header.replace("Authorization: ", "") });
      expect(installed?.match.host).toBe("github.com");
      expect(installed?.transform.headers.authorization).toBe(basic(PUSH_TOKEN));
      expect(pushing.withdrawn).toStrictEqual([installed]);
      expect(pushing.revoked).toStrictEqual([PUSH_TOKEN]);
    });
  });

  it.effect("revokes the token and withdraws the rule when GitHub rejects the push", () => {
    const pushing = scenario({
      push: {
        exitCode: 1,
        stdout: "remote: error: GH013: Repository rule violations found for refs/heads/x.\n",
      },
    });

    return Effect.gen(function* () {
      const error = yield* pushing.run.pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "CodingActionableError",
        code: "PROTECTED_BRANCH",
        context: expect.stringContaining("GH013: Repository rule violations found"),
      });
      expect(pushing.revoked).toStrictEqual([PUSH_TOKEN]);
      expect(pushing.withdrawn).toHaveLength(1);
      expect(pushing.withdrawn[0]?.transform.headers.authorization).toBe(basic(PUSH_TOKEN));
    });
  });

  it.effect("revokes the token when the rule can't be installed after the mint", () => {
    const pushing = scenario({ ruleInstallFails: true });

    return Effect.gen(function* () {
      const error = yield* pushing.run.pipe(Effect.flip);

      expect(error._tag).toBe("CodingEnvironmentUnavailableError");
      expect(pushing.credentials).toHaveLength(1);
      expect(pushing.revoked).toStrictEqual([PUSH_TOKEN]);
      expect(yield* Ref.get(pushing.withdrawals)).toBe(1);
      expect(pushing.pushCall()).toBeUndefined();
    });
  });

  it.effect("still withdraws the rule when GitHub won't revoke the token", () => {
    const pushing = scenario({ revokeFails: true });

    return Effect.gen(function* () {
      const outcome = yield* pushing.run;

      expect(outcome.pushed).toBe(true);
      expect(pushing.revoked).toStrictEqual([PUSH_TOKEN]);
      expect(pushing.withdrawn).toHaveLength(1);
    });
  });

  it.effect("revokes the token and withdraws the rule when the push is interrupted", () => {
    const pushing = scenario({ push: "hang" });

    return Effect.gen(function* () {
      const fiber = yield* Effect.fork(pushing.run);

      yield* Deferred.await(pushing.pushStarted);
      yield* Fiber.interrupt(fiber);

      expect(pushing.revoked).toStrictEqual([PUSH_TOKEN]);
      expect(pushing.withdrawn).toHaveLength(1);
    });
  });

  it.effect("opens a session of its own for the rule when no harness turn is running", () => {
    const pushing = scenario({ freshSession: true });

    return Effect.gen(function* () {
      yield* pushing.run;

      const header = Option.getOrElse(
        configuredValue(pushing.pushCall()?.environment, `http.${PUSH_URL}.extraheader`),
        () => "",
      );

      expect(pushing.freshSessions).toHaveLength(1);
      expect(header).toBe(`Authorization: ${basic(pushing.freshSessions[0] ?? "")}`);
      expect(pushing.withdrawn).toHaveLength(1);
      expect(pushing.revoked).toStrictEqual([PUSH_TOKEN]);
    });
  });

  it.effect("pushes with the repository's hooks, proxies and helpers switched off", () => {
    const pushing = scenario();

    return Effect.gen(function* () {
      yield* pushing.run;

      const environment = pushing.pushCall()?.environment;

      expect(environment).toMatchObject({
        GIT_CONFIG_GLOBAL: "/dev/null",
        GIT_ALLOW_PROTOCOL: "https",
        GIT_TERMINAL_PROMPT: "0",
      });
      expect(configuredValue(environment, "core.hooksPath")).toStrictEqual(
        Option.some("/dev/null"),
      );
      expect(configuredValue(environment, "credential.helper")).toStrictEqual(Option.some(""));
      expect(configuredValue(environment, `http.${PUSH_URL}.proxy`)).toStrictEqual(Option.some(""));
      expect(configuredValue(environment, `http.${PUSH_URL}.lowSpeedTime`)).toStrictEqual(
        Option.some("20"),
      );
      expect(pushing.pushCall()?.timeoutMs).toBe(60_000);
    });
  });

  it.effect("keeps a teammate's rebased commit whose change is already on the branch", () => {
    const rebased = "c".repeat(40);
    const pushing = scenario({
      handed: true,
      remoteHead: "remote-sha",
      publishedHeadSha: "remote-sha",
      ancestor: false,
      commits: [{ sha: rebased, author: GRACE }, { sha: "d".repeat(40) }],
      upstreamPatches: `patch-grace ${"e".repeat(40)}\n`,
      rewrittenPatches: `patch-grace ${rebased}\n`,
      addedFiles: `\u0001${rebased}\u0000\ncerts/dev.pem\u0000`,
    });

    return Effect.gen(function* () {
      const outcome = yield* pushing.run;
      const [upstream, rewritten] = pushing.calls
        .filter(({ command }) => command === "/bin/bash")
        .map(({ args }) => args[1] ?? "");

      expect(outcome).toMatchObject({ pushed: true, forced: true });
      expect(upstream).toContain("'base-sha' 'remote-sha' '--not' 'default-sha'");
      expect(rewritten).toContain(`'--no-walk=unsorted' '${rebased}'`);
    });
  });

  it.effect("still refuses someone else's commit whose change isn't on the branch", () => {
    const pushing = scenario({
      handed: true,
      remoteHead: "remote-sha",
      publishedHeadSha: "remote-sha",
      commits: [{ sha: "c".repeat(40), author: GRACE }],
      upstreamPatches: `patch-grace ${"e".repeat(40)}\n`,
      rewrittenPatches: `patch-changed ${"c".repeat(40)}\n`,
    });

    return Effect.gen(function* () {
      const error = yield* pushing.run.pipe(Effect.flip);

      expect(error).toMatchObject({
        code: "COMMIT_ATTRIBUTION_MISSING",
        context: expect.stringContaining("Grace Hopper"),
        suggestedRecovery: expect.stringContaining("Never change the author"),
      });
      expect(error).toMatchObject({
        suggestedRecovery: expect.not.stringContaining("reset --soft"),
      });
      expect(pushing.credentials).toStrictEqual([]);
    });
  });

  it.effect("refuses to push commits that add secret-looking files and names the file", () => {
    const pushing = scenario({
      addedFiles: "\u0001new-sha\u0000\nconfig/.env.production\u0000src/a.ts\u0000",
    });

    return Effect.gen(function* () {
      const error = yield* pushing.run.pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "CodingActionableError",
        code: "SECRET_FILES",
        path: "config/.env.production",
        message: expect.stringContaining("Nothing was pushed"),
      });
      expect(pushing.credentials).toStrictEqual([]);
      expect(pushing.events).toMatchObject([
        { event: "agent_coding_branch_push_refused", properties: { reason: "secret_files" } },
      ]);
    });
  });

  it.effect("stops before any Git work when GitHub refuses the claimed branch", () => {
    const pushing = scenario({
      target: Effect.fail(
        new CodingProtectedBranchError({
          branch: "main",
          repository: "acme/widget",
          message: "The default branch can only receive changes through a pull request.",
        }),
      ),
    });

    return Effect.gen(function* () {
      const error = yield* pushing.run.pipe(Effect.flip);

      expect(error._tag).toBe("CodingProtectedBranchError");
      expect(pushing.calls).toStrictEqual([]);
      expect(pushing.credentials).toStrictEqual([]);
    });
  });

  it.effect("records a push outcome without branch names, paths or commit text", () => {
    const pushing = scenario({ remoteHead: "remote-sha", publishedHeadSha: "remote-sha" });

    return Effect.gen(function* () {
      yield* pushing.run;

      expect(pushing.events).toStrictEqual([
        {
          event: "agent_coding_branch_pushed",
          properties: {
            conversation_id: "conversation-1",
            repository_id: "123",
            auto_published: false,
            initial_commit: false,
            outcome: "pushed",
            adopted: false,
            created: false,
            forced: false,
            handed: false,
            workflows: false,
            commits_pushed: 1,
          },
        },
      ]);
    });
  });

  it.effect("records why a push was refused and flags an auto-published turn", () => {
    const pushing = scenario({
      remoteHead: "moved-sha",
      publishedHeadSha: "published-sha",
      ancestor: false,
      autoPublished: true,
    });

    return Effect.gen(function* () {
      yield* pushing.run.pipe(Effect.flip);

      expect(pushing.events).toStrictEqual([
        {
          event: "agent_coding_branch_push_refused",
          properties: {
            conversation_id: "conversation-1",
            repository_id: "123",
            auto_published: true,
            initial_commit: false,
            reason: "moved",
          },
        },
      ]);
    });
  });

  it.effect("marks a forced push over the tool's own earlier publication", () => {
    const pushing = scenario({
      remoteHead: "published-sha",
      publishedHeadSha: "published-sha",
      ancestor: false,
    });

    return Effect.gen(function* () {
      const outcome = yield* pushing.run;

      expect(outcome).toMatchObject({ pushed: true, forced: true, created: false });
      expect(pushing.pushCall()?.args).toContain(
        `--force-with-lease=refs/heads/${BRANCH}:published-sha`,
      );
    });
  });

  it.effect("relaxes the branch pattern only for a handed claim and anchors on the base", () => {
    const pushing = scenario({
      handed: true,
      base: "feature/parent",
      baseHead: "parent-sha",
    });

    return Effect.gen(function* () {
      yield* pushing.run;

      expect(pushing.targets).toMatchObject([
        { branch: BRANCH, handed: true, base: Option.some("feature/parent") },
      ]);
      expect(
        pushing.calls.find(({ args }) => args[0] === "log" && args[1] === "-z")?.args,
      ).toContain("parent-sha");
      expect(pushing.calls.map(({ args }) => args.join(" "))).toContain(
        "diff --name-only parent-sha...head-sha -- .github/workflows",
      );
    });
  });
});
