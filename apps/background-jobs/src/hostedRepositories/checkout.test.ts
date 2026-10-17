import type { HarnessV1RequestTransformation } from "@ai-sdk/harness";
import type {
  HarnessSandboxSession,
  HostedRepositoryRecord,
  RecordHostedPushOptions,
  VercelSandboxInstance,
} from "@reintersect/effect/services";
import { Buffer } from "node:buffer";
import { describe, expect, it } from "@effect/vitest";
import { HostedRepositories, HostedRepositoryLocation } from "@reintersect/effect/services";
import { Array, Effect, Exit, Layer, Option, Redacted } from "effect";
import { EMPTY_TREE_SHA } from "#services/codingWorkspaceEmptyRepository";
import { pushHostedRepository } from "./checkout";
import { HostedRepositoryPushRefusedError } from "./errors";

const REMOTE_URL = "https://reintersect.code.storage/development/workspace-1/repository-1.git";
const REAL_AUTHORIZATION = `Basic ${Buffer.from("t:real-jwt").toString("base64")}`;
const LOCAL_HEAD = "local-head-sha";

interface GitCall {
  readonly args: ReadonlyArray<string>;
  readonly environment: Readonly<Record<string, string>>;
}

interface ScenarioOptions {
  readonly repository?: Partial<HostedRepositoryRecord>;
  readonly remoteHeads?: string;
  readonly push?: { readonly exitCode: number; readonly output: string };
  readonly committed?: ReadonlyArray<string>;
}

const record = (overrides: Partial<HostedRepositoryRecord> = {}): HostedRepositoryRecord => ({
  id: "repository-1",
  workspaceId: "workspace-1",
  createdByMemberId: Option.some("member-1"),
  kind: "AppSource",
  name: "oncall-handover",
  location: HostedRepositoryLocation.CodeStorage({
    name: "development/workspace-1/repository-1",
  }),
  defaultBranch: "main",
  headSha: Option.none(),
  lastPushedAt: Option.none(),
  status: "Active",
  movedToId: Option.none(),
  linkedApp: Option.none(),
  createdAt: new Date("2026-10-17T09:00:00.000Z"),
  ...overrides,
});

const scenario = (options: ScenarioOptions = {}) => {
  const calls: Array<GitCall> = [];
  const added: Array<HarnessV1RequestTransformation> = [];
  const withdrawn: Array<HarnessV1RequestTransformation> = [];
  const recorded: Array<RecordHostedPushOptions> = [];
  const repository = record(options.repository);

  const reply = (args: ReadonlyArray<string>) => {
    const joined = args.join(" ");

    if (joined.startsWith("ls-remote")) return { exitCode: 0, output: options.remoteHeads ?? "" };
    if (args.includes("--name-only")) {
      return { exitCode: 0, output: (options.committed ?? []).join("\0") };
    }
    if (joined.includes("rev-parse")) return { exitCode: 0, output: `${LOCAL_HEAD}\n` };
    if (args[0] === "push") return options.push ?? { exitCode: 0, output: "" };

    return { exitCode: 0, output: "" };
  };

  const rules = {
    installedTransformations: Effect.sync(() => added),
    reissueCredential: () => Effect.void,
    withdrawRequestTransformations: (
      predicate: (rule: HarnessV1RequestTransformation) => boolean,
    ) =>
      Effect.sync(() => {
        withdrawn.push(...Array.filter(added, predicate));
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
    runCommand: ({
      args = [],
      environment = {},
    }: {
      readonly args?: ReadonlyArray<string>;
      readonly environment?: Readonly<Record<string, string>>;
    }) =>
      Effect.sync(() => {
        const { exitCode, output } = reply(args);

        calls.push({ args, environment });

        return {
          commandId: `command-${calls.length}`,
          exitCode,
          output,
          stdout: output,
          stderr: "",
        };
      }),
    harnessSession: () => Effect.succeed(rules),
  } as unknown as VercelSandboxInstance;

  const layer = Layer.succeed(HostedRepositories, {
    credentialsFor: () =>
      Effect.succeed({
        provider: "CodeStorage",
        remoteUrl: REMOTE_URL,
        username: "t",
        password: Redacted.make("real-jwt"),
        authorization: Redacted.make(REAL_AUTHORIZATION),
        expiresAt: new Date("2026-10-17T09:10:00.000Z"),
      }),
    recordPush: (pushed: RecordHostedPushOptions) =>
      Effect.sync(() => {
        recorded.push(pushed);

        return true;
      }),
  } as unknown as HostedRepositories);

  const push = pushHostedRepository({ sandbox, repository, path: "/reintersect/sandbox/app" }).pipe(
    Effect.provide(layer),
  );

  return { calls, added, withdrawn, recorded, push };
};

const pushCall = (calls: ReadonlyArray<GitCall>) =>
  Array.findFirst(calls, ({ args }) => args[0] === "push");

describe("pushHostedRepository", () => {
  it.effect("bootstraps an empty remote with a create-only lease and records the head", () => {
    const run = scenario();

    return Effect.gen(function* () {
      const result = yield* run.push;

      expect(result).toStrictEqual({
        status: "pushed",
        headSha: LOCAL_HEAD,
        bootstrap: true,
        recorded: true,
      });
      expect(Option.map(pushCall(run.calls), ({ args }) => args)).toStrictEqual(
        Option.some([
          "push",
          "--no-verify",
          "--no-follow-tags",
          "--recurse-submodules=no",
          "--porcelain",
          "--force-with-lease=refs/heads/main:",
          REMOTE_URL,
          "HEAD:refs/heads/main",
        ]),
      );
      expect(run.recorded.map(({ headSha, bootstrap }) => ({ headSha, bootstrap }))).toStrictEqual([
        { headSha: LOCAL_HEAD, bootstrap: true },
      ]);
      expect(run.added).toHaveLength(1);
      expect(run.added[0]?.match.host).toBe("reintersect.code.storage");
      expect(run.added[0]?.transform.headers).toStrictEqual({ authorization: REAL_AUTHORIZATION });
      expect(run.withdrawn).toStrictEqual(run.added);
      expect(JSON.stringify(run.calls)).not.toContain(REAL_AUTHORIZATION);
      expect(JSON.stringify(run.calls)).not.toContain("real-jwt");
    });
  });

  it.effect("refuses the bootstrap when the remote already has branches", () => {
    const run = scenario({ remoteHeads: "abc123\trefs/heads/experiment\n" });

    return Effect.gen(function* () {
      const exit = yield* Effect.exit(run.push);

      expect(exit).toStrictEqual(
        Exit.fail(
          new HostedRepositoryPushRefusedError({
            repositoryId: "repository-1",
            reason: "not-empty",
            message:
              "The remote already has branches, so the first push can't create its default branch",
          }),
        ),
      );
      expect(pushCall(run.calls)).toStrictEqual(Option.none());
      expect(run.recorded).toStrictEqual([]);
      expect(run.withdrawn).toStrictEqual(run.added);
    });
  });

  it.effect("refuses every push while the repository is moving", () => {
    const run = scenario({ repository: { status: "Moving" } });

    return Effect.gen(function* () {
      const exit = yield* Effect.exit(run.push);

      expect(Exit.isFailure(exit)).toBe(true);
      expect(pushCall(run.calls)).toStrictEqual(Option.none());
    });
  });

  it.effect("fast-forwards later pushes without a lease or a forced refspec", () => {
    const run = scenario({
      repository: { headSha: Option.some("remote-head") },
      remoteHeads: "remote-head\trefs/heads/main\n",
    });

    return Effect.gen(function* () {
      const result = yield* run.push;
      const args = Option.getOrThrow(Option.map(pushCall(run.calls), (call) => call.args));

      expect(result.bootstrap).toBe(false);
      expect(Array.some(args, (arg) => arg.startsWith("--force"))).toBe(false);
      expect(args.at(-1)).toBe("HEAD:refs/heads/main");
    });
  });

  it.effect("surfaces a ruleset rejection and still withdraws the credential rule", () => {
    const run = scenario({
      repository: { headSha: Option.some("remote-head") },
      remoteHeads: "remote-head\trefs/heads/main\n",
      push: { exitCode: 1, output: "remote: error: GH013: Repository rule violations found" },
    });

    return Effect.gen(function* () {
      const exit = yield* Effect.exit(run.push);

      expect(
        Exit.match(exit, {
          onFailure: (cause) => JSON.stringify(cause),
          onSuccess: () => "pushed",
        }),
      ).toContain("protected-branch");
      expect(run.recorded).toStrictEqual([]);
      expect(run.withdrawn).toStrictEqual(run.added);
    });
  });

  it.effect.each([
    { plan: "the bootstrap", base: EMPTY_TREE_SHA, scenario: {} },
    {
      plan: "a fast-forward",
      base: "remote-head",
      scenario: {
        repository: { headSha: Option.some("remote-head") },
        remoteHeads: "remote-head\trefs/heads/main\n",
      },
    },
  ])(
    "refuses $plan when a commit adds a secret file forced past .gitignore",
    ({ base, scenario: options }) => {
      const run = scenario({ ...options, committed: ["src/index.ts", ".dev.vars"] });

      return Effect.gen(function* () {
        const error = yield* Effect.flip(run.push);
        const diff = Array.findFirst(run.calls, ({ args }) => args.includes("--name-only"));

        expect(error).toMatchObject({
          _tag: "HostedRepositoryCheckoutRefusedError",
          reason: "secret-files",
          message: expect.stringContaining(".dev.vars"),
        });
        expect(Option.map(diff, ({ args }) => args.slice(-2))).toStrictEqual(
          Option.some([base, "HEAD"]),
        );
        expect(pushCall(run.calls)).toStrictEqual(Option.none());
        expect(run.recorded).toStrictEqual([]);
      });
    },
  );
});
