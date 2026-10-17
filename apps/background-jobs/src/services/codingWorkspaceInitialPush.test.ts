import type { HarnessV1RequestTransformation } from "@ai-sdk/harness";
import type { HarnessSandboxSession, VercelSandboxInstance } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService, CurrentUser } from "@reintersect/effect/services";
import { S3TestLayer } from "@reintersect/effect/test";
import { Effect, Layer, Option, Redacted, Ref } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { CodingProtectedBranchError } from "#ai/tools/coding/errors";
import { GithubCoding } from "#services/githubCoding";
import { pushInitialCommit } from "./codingWorkspaceInitialPush";
import { CodingTouchedRepositories } from "./codingWorkspaceTypes";

const TASK_BRANCH = "reintersect/scaffold-the-first-page";
const PUSH_URL = "https://github.com/acme/widget.git";
const BOT = {
  name: "Reintersect Agent",
  email: "515151+reintersect-dev[bot]@users.noreply.github.com",
};
const ADA = { name: "Ada Lovelace", email: "ada@example.com" };

interface GitReply {
  readonly exitCode?: number;
  readonly stdout?: string;
}

interface CommitRecordOptions {
  readonly sha: string;
  readonly committer?: typeof BOT;
}

const commitRecord = ({ sha, committer = BOT }: CommitRecordOptions) =>
  [
    sha,
    "",
    ADA.name,
    ADA.email,
    "2026-10-16T10:00:00Z",
    committer.name,
    committer.email,
    "2026-10-16T10:00:01Z",
    `feat(app): scaffold the first page\n\nCo-authored-by: ${BOT.name} <${BOT.email}>\n`,
  ].join("\0");

interface ScenarioOptions {
  readonly remoteHead?: string;
  readonly unborn?: boolean;
  readonly commits?: ReadonlyArray<CommitRecordOptions>;
  readonly addedFiles?: string;
  readonly push?: GitReply;
  readonly target?: Effect.Effect<never, CodingProtectedBranchError>;
}

const scenario = (options: ScenarioOptions = {}) => {
  const calls: Array<ReadonlyArray<string>> = [];
  const added: Array<HarnessV1RequestTransformation> = [];
  const credentials: Array<Record<string, unknown>> = [];
  const revoked: Array<string> = [];
  const updates: Array<Record<string, unknown>> = [];
  const events: Array<{ readonly event: string; readonly properties: Record<string, unknown> }> =
    [];
  const touched = Ref.unsafeMake<ReadonlyMap<string, ReadonlySet<string>>>(new Map());

  const replies: ReadonlyArray<readonly [string, () => GitReply]> = [
    ["rev-parse", () => (options.unborn === true ? { exitCode: 128 } : { stdout: "head-sha\n" })],
    ["config --get-all", () => ({ stdout: "+refs/heads/*:refs/remotes/origin/*\n" })],
    ["log -z --diff-filter=A", () => ({ stdout: options.addedFiles ?? "" })],
    [
      "log -z",
      () => ({
        stdout: (options.commits ?? [{ sha: "head-sha" }])
          .map((record) => `${commitRecord(record)}\0`)
          .join(""),
      }),
    ],
  ];
  const reply = (args: ReadonlyArray<string>) => {
    const routed: GitReply =
      args[0] === "push"
        ? (options.push ?? {})
        : (replies.find(([prefix]) => args.join(" ").startsWith(prefix))?.[1]() ?? {});
    const stdout = routed.stdout ?? "";

    return {
      commandId: `command-${calls.length}`,
      exitCode: routed.exitCode ?? 0,
      output: stdout,
      stderr: "",
      stdout,
    };
  };

  const rules = {
    withdrawRequestTransformations: () => Effect.void,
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
        calls.push(args);

        return reply(args);
      }),
  } as unknown as VercelSandboxInstance;

  const layer = Layer.mergeAll(
    Layer.succeed(GithubCoding, {
      initialPushTarget: () =>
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
          remoteHead: Option.fromNullable(options.remoteHead),
        }),
      pushCredential: (input: Record<string, unknown>) =>
        Effect.sync(() => {
          credentials.push(input);

          return { token: Redacted.make("ghs_push_token") };
        }),
      revokeCredential: (token: Redacted.Redacted<string>) =>
        Effect.sync(() => {
          revoked.push(Redacted.value(token));
        }),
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
      memberAgentConversationCodingRepository: {
        update: (input: Record<string, unknown>) =>
          Effect.sync(() => {
            updates.push(input);

            return input;
          }),
      },
    } as unknown as PrismaService),
    Layer.succeed(CurrentUser, { memberId: "member-1", orgId: "org-1", userId: "user-1" }),
    Layer.succeed(CodingConversationContext, {
      conversationId: "conversation-1",
      pushRules: Ref.unsafeMake(Option.some(rules)),
    }),
    Layer.succeed(CodingTouchedRepositories, touched),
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

  const run = pushInitialCommit({
    sandbox,
    repo: {
      id: "repository-row",
      githubRepositoryId: "123",
      localPath: "/reintersect/sandbox/repositories/acme-widget",
      branchName: TASK_BRANCH,
    },
    autoPublished: false,
  }).pipe(Effect.provide(layer));

  const pushCall = () => calls.find((args) => args[0] === "push");

  return { run, calls, added, credentials, revoked, updates, events, touched, pushCall };
};

describe("pushInitialCommit", () => {
  it.effect("creates the default branch of an empty repository with a create-only lease", () => {
    const pushing = scenario();

    return Effect.gen(function* () {
      const result = yield* pushing.run;

      expect(pushing.pushCall()).toStrictEqual([
        "push",
        "--no-verify",
        "--no-follow-tags",
        "--recurse-submodules=no",
        "--porcelain",
        "--force-with-lease=refs/heads/main:",
        PUSH_URL,
        "head-sha:refs/heads/main",
      ]);
      expect(pushing.credentials).toStrictEqual([
        { installationId: "installation-1", repositoryId: "123", workflows: false },
      ]);
      expect(pushing.revoked).toStrictEqual(["ghs_push_token"]);
      expect(pushing.calls).toContainEqual(["update-ref", "refs/remotes/origin/main", "head-sha"]);
      expect(pushing.calls).toContainEqual(["checkout", "-b", TASK_BRANCH]);
      expect(pushing.updates).toStrictEqual([
        {
          where: { id: "repository-row" },
          data: { baseSha: "head-sha", defaultBranch: "main" },
        },
      ]);
      expect(result).toMatchObject({
        status: "initialCommit",
        repository: "acme/widget",
        branch: "main",
        url: "https://github.com/acme/widget",
        headSha: "head-sha",
        commitsPushed: 1,
      });
      expect(result.note).toContain("no pull request");
      expect(result.note).toContain(TASK_BRANCH);
      expect((yield* Ref.get(pushing.touched)).get("conversation-1")?.has("123")).toBe(true);
    });
  });

  it.effect("checks every commit and every added file, including the root commit's", () => {
    const pushing = scenario();

    return Effect.gen(function* () {
      yield* pushing.run;

      expect(
        pushing.calls.find((args) => args[0] === "log" && args[2] === "--reverse"),
      ).toStrictEqual([
        "log",
        "-z",
        "--reverse",
        expect.stringMatching(/^--format=/u),
        "head-sha",
        "--not",
        "--",
      ]);
      expect(pushing.calls.find((args) => args.includes("--diff-filter=A"))).toContain("--root");
      expect(pushing.calls).toContainEqual([
        "diff",
        "--name-only",
        "4b825dc642cb6eb9a060e54bf8d69288fbee4904",
        "head-sha",
        "--",
        ".github/workflows",
      ]);
    });
  });

  it.effect("records the first push as a created branch flagged as the initial commit", () => {
    const pushing = scenario();

    return Effect.gen(function* () {
      yield* pushing.run;

      expect(pushing.events).toStrictEqual([
        {
          event: "agent_coding_branch_pushed",
          properties: {
            conversation_id: "conversation-1",
            repository_id: "123",
            auto_published: false,
            initial_commit: true,
            outcome: "pushed",
            adopted: false,
            created: true,
            forced: false,
            handed: false,
            workflows: false,
            commits_pushed: 1,
          },
        },
      ]);
    });
  });

  it.effect("refuses to overwrite a default branch that appeared on GitHub", () => {
    const pushing = scenario({ remoteHead: "their-first-commit" });

    return Effect.gen(function* () {
      const error = yield* pushing.run.pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "CodingActionableError",
        code: "BRANCH_MOVED",
        message: expect.stringContaining("main already exists in acme/widget"),
        suggestedRecovery: expect.stringContaining("git fetch origin main"),
      });
      expect(pushing.pushCall()).toBeUndefined();
      expect(pushing.credentials).toStrictEqual([]);
      expect(pushing.updates).toStrictEqual([
        {
          where: { id: "repository-row" },
          data: { baseSha: "their-first-commit", defaultBranch: "main" },
        },
      ]);
      expect(pushing.events).toStrictEqual([
        {
          event: "agent_coding_branch_push_refused",
          properties: {
            conversation_id: "conversation-1",
            repository_id: "123",
            auto_published: false,
            initial_commit: true,
            reason: "moved",
          },
        },
      ]);
    });
  });

  it.effect("reports a lease that lost the race for the default branch as a moved branch", () => {
    const pushing = scenario({
      push: { exitCode: 1, stdout: "! [rejected] head-sha -> main (stale info)" },
    });

    return Effect.gen(function* () {
      const error = yield* pushing.run.pipe(Effect.flip);

      expect(error).toMatchObject({ _tag: "CodingActionableError", code: "BRANCH_MOVED" });
      expect(pushing.updates).toStrictEqual([]);
      expect(pushing.revoked).toStrictEqual(["ghs_push_token"]);
    });
  });

  it.effect("finishes the bookkeeping without pushing when GitHub already has this head", () => {
    const pushing = scenario({ remoteHead: "head-sha" });

    return Effect.gen(function* () {
      const result = yield* pushing.run;

      expect(pushing.pushCall()).toBeUndefined();
      expect(pushing.credentials).toStrictEqual([]);
      expect(pushing.updates).toStrictEqual([
        { where: { id: "repository-row" }, data: { baseSha: "head-sha", defaultBranch: "main" } },
      ]);
      expect(result).toMatchObject({ status: "initialCommit", commitsPushed: 0 });
      expect(result.note).toContain("nothing new was pushed");
    });
  });

  it.effect("keeps refusing commits without the Reintersect Agent as committer", () => {
    const pushing = scenario({
      commits: [{ sha: "head-sha", committer: { name: "Someone", email: "someone@example.com" } }],
    });

    return Effect.gen(function* () {
      const error = yield* pushing.run.pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "CodingActionableError",
        code: "COMMIT_ATTRIBUTION_MISSING",
      });
      expect(pushing.pushCall()).toBeUndefined();
      expect(pushing.updates).toStrictEqual([]);
    });
  });

  it.effect("keeps refusing files that look like secrets", () => {
    const pushing = scenario({ addedFiles: "\u0001head-sha\0\n.env\0src/index.ts\0" });

    return Effect.gen(function* () {
      const error = yield* pushing.run.pipe(Effect.flip);

      expect(error).toMatchObject({ _tag: "CodingActionableError", code: "SECRET_FILES" });
      expect(pushing.pushCall()).toBeUndefined();
      expect(pushing.credentials).toStrictEqual([]);
    });
  });

  it.effect("keeps refusing a default branch a GitHub ruleset protects", () => {
    const pushing = scenario({
      target: Effect.fail(
        new CodingProtectedBranchError({
          branch: "main",
          repository: "acme/widget",
          message: "A GitHub ruleset protects this branch.",
        }),
      ),
    });

    return Effect.gen(function* () {
      const error = yield* pushing.run.pipe(Effect.flip);

      expect(error._tag).toBe("CodingProtectedBranchError");
      expect(pushing.pushCall()).toBeUndefined();
      expect(pushing.events[0]?.properties).toMatchObject({
        reason: "protected",
        initial_commit: true,
      });
    });
  });

  it.effect("asks for a commit before the first push", () => {
    const pushing = scenario({ unborn: true });

    return Effect.gen(function* () {
      const error = yield* pushing.run.pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "CodingCommitRejectedError",
        message: "This repository has no commits yet.",
      });
      expect(pushing.pushCall()).toBeUndefined();
    });
  });
});
