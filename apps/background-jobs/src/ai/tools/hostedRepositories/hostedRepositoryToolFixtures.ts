import type { HarnessV1RequestTransformation } from "@ai-sdk/harness";
import type { HarnessSandboxSession, VercelSandboxInstance } from "@reintersect/effect/services";
import type { TurnUser } from "#ai/agentTurnContext";
import type {
  CodingActionableError,
  CodingEnvironmentUnavailableError,
} from "#ai/tools/coding/errors";
import type { RepositorySetupStatus } from "#ai/tools/coding/schemas";
import type { CheckoutSetupOptions } from "#services/codingWorkspaceCheckoutSetup";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  type PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import {
  CurrentUser,
  HostedRepositories,
  VercelSandboxFileNotFoundError,
} from "@reintersect/effect/services";
import {
  CodeStorageTestLayer,
  GithubRepositoriesAppTestLayer,
  PosthogTest,
} from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer, Match, Option, Ref } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { CodingWorkspace } from "#services/codingWorkspace";
import { HostedRepositoryTurn } from "./context";

export const LOCAL_HEAD = "local-head-sha";

export const BRUNO: TurnUser = {
  memberId: BRUNO_MEMBER_ID,
  userId: BRUNO_USER_ID,
  orgId: REINTERSECT_ORG_ID,
};

export interface GitCall {
  readonly args: ReadonlyArray<string>;
  readonly environment: Readonly<Record<string, string>>;
}

export interface WrittenFile {
  readonly path: string;
  readonly content: string;
}

export interface SandboxScenarioOptions {
  readonly folderExists?: boolean;
  readonly files?: ReadonlyArray<string>;
  readonly gitRepository?: boolean;
  readonly config?: Readonly<Record<string, string>>;
  readonly head?: string;
  readonly pending?: boolean;
  readonly untracked?: ReadonlyArray<string>;
  readonly remoteHeads?: string;
  readonly push?: { readonly exitCode: number; readonly output: string };
  readonly onPush?: Effect.Effect<void, unknown, PrismaService>;
  readonly packageJson?: string;
  readonly checkoutSetup?: Effect.Effect<
    Option.Option<RepositorySetupStatus>,
    CodingActionableError | CodingEnvironmentUnavailableError
  >;
}

interface CommandResult {
  readonly exitCode: number;
  readonly output: string;
}

const ok = (output = ""): CommandResult => ({ exitCode: 0, output });

const failed = (output = ""): CommandResult => ({ exitCode: 1, output });

export const scenarioSandbox = (options: SandboxScenarioOptions = {}) => {
  const calls: Array<GitCall> = [];
  const shellCommands: Array<string> = [];
  const setups: Array<CheckoutSetupOptions> = [];
  const written: Array<WrittenFile> = [];
  const added: Array<HarnessV1RequestTransformation> = [];
  const config = new Map(Object.entries(options.config ?? {}));
  const state = {
    gitRepository: options.gitRepository ?? false,
    head: Option.fromNullable(options.head),
    pending: options.pending ?? true,
  };
  const remoteSha = Option.fromNullable(options.remoteHeads?.split(/\s+/u)[0]);

  const remember = (update: () => void) => {
    update();

    return ok();
  };

  const localGit = (command: string | undefined, rest: ReadonlyArray<string>) =>
    Match.value(command).pipe(
      Match.when("config", () =>
        rest[0] === "--get"
          ? Option.match(Option.fromNullable(config.get(rest[1] ?? "")), {
              onNone: () => failed(),
              onSome: (value) => ok(`${value}\n`),
            })
          : remember(() => config.set(rest[0] ?? "", rest[1] ?? "")),
      ),
      Match.when("diff", () => (rest.includes("--name-only") || !state.pending ? ok() : failed())),
      Match.when("commit", () =>
        remember(() => {
          state.head = Option.some(LOCAL_HEAD);
          state.pending = false;
        }),
      ),
      Match.when("merge", () =>
        remember(() => {
          state.head = remoteSha;
        }),
      ),
      Match.orElse(() => ok()),
    );

  const git = (args: ReadonlyArray<string>): CommandResult => {
    const joined = args.join(" ");
    const [first, , command, ...rest] = args;

    if (joined.endsWith("rev-parse --git-dir")) {
      return state.gitRepository ? ok(".git\n") : { exitCode: 128, output: "not a git repository" };
    }
    if (joined.includes("HEAD^{commit}")) {
      return Option.match(state.head, { onNone: () => failed(), onSome: (sha) => ok(`${sha}\n`) });
    }

    return Match.value(first).pipe(
      Match.when("init", () =>
        remember(() => {
          state.gitRepository = true;
        }),
      ),
      Match.when("ls-remote", () => ok(options.remoteHeads ?? "")),
      Match.when("push", () => options.push ?? ok()),
      Match.when("clone", () =>
        remember(() => {
          state.head = remoteSha;
        }),
      ),
      Match.when("-C", () => localGit(command, rest)),
      Match.orElse(() => ok()),
    );
  };

  const folderEntries = () => [
    ...(options.files ?? ["package.json", "package-lock.json", "src"]),
    ...Array.map(written, ({ path }) => path.slice(path.lastIndexOf("/") + 1)),
  ];

  const shell = (command: string): CommandResult => {
    if (command.startsWith("test -d")) return (options.folderExists ?? true) ? ok() : failed();
    if (command.startsWith("ls -1A")) return ok(`${folderEntries().join("\n")}\n`);
    if (command.includes("grep")) return ok();
    if (command.includes("ls-files --others")) return ok((options.untracked ?? []).join("\0"));

    return ok();
  };

  const result = ({ exitCode, output }: CommandResult) => ({
    commandId: `command-${calls.length}`,
    exitCode,
    output,
    stdout: output,
    stderr: "",
  });

  const rules = {
    installedTransformations: Effect.sync(() => added),
    reissueCredential: () => Effect.void,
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
    runCommand: ({
      args = [],
      environment = {},
    }: {
      readonly args?: ReadonlyArray<string>;
      readonly environment?: Readonly<Record<string, string>>;
    }) =>
      Effect.sync(() => {
        calls.push({ args, environment });

        return result(git(args));
      }).pipe(
        Effect.tap(() => Effect.when(options.onPush ?? Effect.void, () => args[0] === "push")),
      ),
    executeCommand: ({ command }: { readonly command: string }) =>
      Effect.sync(() => {
        shellCommands.push(command);

        return result(shell(command));
      }),
    readFile: ({ path }: { readonly path: string }) =>
      path.endsWith("/package.json")
        ? Effect.succeed(options.packageJson ?? "{}")
        : Effect.fail(
            new VercelSandboxFileNotFoundError({
              operation: "filesystem.read",
              resourceId: path,
              message: "The sandbox file was not found.",
            }),
          ),
    writeFile: ({ path, content }: WrittenFile) =>
      Effect.sync(() => {
        written.push({ path, content });
      }),
    harnessSession: () => Effect.succeed(rules),
  } as unknown as VercelSandboxInstance;

  const workspace = Layer.succeed(CodingWorkspace, {
    sandbox: () => Effect.succeed({ wrapper: sandbox }),
    runCheckoutSetup: (setup: CheckoutSetupOptions) =>
      Effect.sync(() => setups.push(setup)).pipe(
        Effect.zipRight(options.checkoutSetup ?? Effect.succeedNone),
      ),
  } as unknown as CodingWorkspace);

  return { calls, shellCommands, setups, written, config, state, sandbox, workspace };
};

export const pushCallOf = (calls: ReadonlyArray<GitCall>) =>
  Array.findFirst(calls, ({ args }) => args[0] === "push");

export const commitCallOf = (calls: ReadonlyArray<GitCall>) =>
  Array.findFirst(calls, ({ args }) => args[2] === "commit");

export const HostedRepositoriesTestLayer = HostedRepositories.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(Layer.mergeAll(CodeStorageTestLayer, GithubRepositoriesAppTestLayer)),
  Layer.provideMerge(createAllDbsLayer({ seed: true })),
);

export const asMember =
  (user: TurnUser) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    effect.pipe(
      Effect.provideService(CurrentUser, user),
      Effect.provideService(HostedRepositoryTurn, { agentKind: "claudeCode" }),
      Effect.provideService(CodingConversationContext, {
        conversationId: "hosted-repositories-chat",
        pushRules: Ref.unsafeMake(Option.none<HarnessSandboxSession>()),
      }),
    );

export const capturedEvents = (event: string) =>
  Effect.flatMap(PosthogTest, ({ getCapturedEvents }) => getCapturedEvents).pipe(
    Effect.map((events) => Array.filter(events, (captured) => captured.event === event)),
  );
