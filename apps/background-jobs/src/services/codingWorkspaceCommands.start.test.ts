import type { CodingRuntimeSchedulingService } from "#services/codingRuntimeScheduling";
import { Buffer } from "node:buffer";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  CurrentUser,
  VercelSandbox,
  type VercelSandboxInstance,
} from "@reintersect/effect/services";
import { ConfigProvider, Effect, Exit, Layer, Option, Ref } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { CodingActionableError } from "#ai/tools/coding/errors";
import { CodingSandboxRuntime } from "#exports/services/codingSandboxRuntime";
import { CodingEnvironmentVariables } from "#services/codingEnvironmentVariables";
import { CodingRuntimeScheduling } from "#services/codingRuntimeScheduling";
import { CodingWorkspaceSetup } from "#services/codingWorkspaceSetup";
import { GithubCoding } from "#services/githubCoding";
import { startCommand } from "./codingWorkspaceCommands";
import { CodingTouchedRepositories, SANDBOX_BASE_ENVIRONMENT } from "./codingWorkspaceTypes";

const PROBE_STDOUT = "runner=0\ncurrent=0\nrg=0\ngh=0\nhelper=0\nlink=0\n";
const SANDBOX_TOKEN = "ghs_sandbox";

const sandboxRow = {
  id: "sandbox-row",
  conversationId: "conversation-1",
  vercelSandboxName: "vercel-sandbox-1",
  state: "Running",
  runtimeSessionId: "vercel-session-1",
  lifecycleRevision: 1,
  leaseCommittedAt: new Date(0),
  lastTurnAt: new Date(0),
  expiresAt: new Date(0),
};

const repositoryRow = {
  id: "repository-row",
  sandboxId: "sandbox-row",
  githubRepositoryId: "123",
  owner: "acme",
  name: "widget",
  localPath: "/vercel/sandbox/repositories/acme-widget",
};

const secondRepositoryRow = {
  ...repositoryRow,
  id: "repository-row-2",
  githubRepositoryId: "456",
  name: "widget2",
  localPath: "/vercel/sandbox/repositories/acme-widget2",
};

interface CommandLaunch {
  readonly args: ReadonlyArray<string>;
  readonly environment: Record<string, string>;
}

const launchedCommand = (launch: CommandLaunch | undefined) =>
  Buffer.from(launch?.args[3] ?? "", "base64").toString("utf8");

interface FixtureOptions {
  readonly previewRoot?: string;
  readonly environment?: Readonly<Record<string, string>>;
  readonly repositories?: ReadonlyArray<typeof repositoryRow>;
  readonly directoryExitCode?: number;
}

const startFixture = (options: FixtureOptions = {}) => {
  const scopes: Array<ReadonlyArray<string>> = [];
  const launches: Array<CommandLaunch> = [];
  const created: Array<Record<string, unknown>> = [];
  const creations: Array<Record<string, unknown>> = [];
  const repositories = options.repositories ?? [repositoryRow];
  const touched = Ref.unsafeMake<ReadonlyMap<string, ReadonlySet<string>>>(new Map());
  const wrapper = {
    id: "vercel-sandbox-1",
    runtimeSession: Effect.succeed({
      id: "vercel-session-1",
      status: "running",
      createdAt: new Date(0),
      expiresAt: new Date(3_600_000),
    }),
    start: Effect.void,
    commitLease: Effect.void,
    extendTimeout: () => Effect.void,
    writeFile: () => Effect.void,
    executeCommand: ({ command }: { readonly command: string }) => {
      const stdout = command.includes("runner=$?") ? PROBE_STDOUT : "";

      return Effect.succeed({
        commandId: "probe",
        exitCode: command.startsWith("[ -d ") ? (options.directoryExitCode ?? 0) : 0,
        output: stdout,
        stderr: "",
        stdout,
      });
    },
    startCommand: ({ args, environment }: CommandLaunch) =>
      Effect.sync(() => {
        launches.push({ args, environment });

        return { id: "vercel-command-1", transferToBackground: Effect.void };
      }),
  } as unknown as VercelSandboxInstance;
  const layer = Layer.mergeAll(
    Layer.setConfigProvider(
      ConfigProvider.fromMap(
        new Map(
          options.previewRoot === undefined ? [] : [["PREVIEW_PROXY_ROOT", options.previewRoot]],
        ),
      ),
    ),
    Layer.succeed(PrismaService, {
      $transaction: <A, E, R>(effect: Effect.Effect<A, E, R>) => effect,
      memberAgentConversationCodingSandboxSecret: {
        findUnique: () => Effect.succeed({ sandboxId: "sandbox-row" }),
      },
      memberAgentConversationCodingPreview: {
        findMany: () => Effect.succeed([]),
        updateMany: () => Effect.succeed({ count: 0 }),
      },
      memberAgentConversationCodingSandbox: {
        upsert: () => Effect.succeed(sandboxRow),
        findUniqueOrThrow: () => Effect.succeed(sandboxRow),
      },
      memberAgentConversationCodingRepository: {
        findMany: () => Effect.succeed(repositories),
      },
      memberAgentConversationCodingCommand: {
        create: ({ data }: { readonly data: Record<string, unknown> }) =>
          Effect.sync(() => {
            created.push(data);

            return data;
          }),
      },
      memberAgentConversationCodingCommandEnvironment: { create: () => Effect.void },
    } as unknown as PrismaService),
    Layer.succeed(VercelSandbox, {
      createSandbox: (creation: Record<string, unknown>) =>
        Effect.sync(() => {
          creations.push(creation);

          return wrapper;
        }),
    } as unknown as VercelSandbox),
    Layer.succeed(CodingEnvironmentVariables, {
      personalAvailable: () => Effect.succeed(true),
      effective: () =>
        Effect.succeed({
          names: [],
          personalIncluded: false,
          sensitiveEnvironment: {},
          sensitiveValues: [],
          values: options.environment ?? {},
        }),
      encryptCommandEnvironment: () => Effect.succeed("encrypted-environment"),
    } as unknown as CodingEnvironmentVariables),
    Layer.succeed(CodingWorkspaceSetup, {} as unknown as CodingWorkspaceSetup),
    Layer.succeed(GithubCoding, {
      sandboxCredential: ({ repositoryIds }: { readonly repositoryIds: ReadonlyArray<string> }) =>
        Effect.sync(() => {
          scopes.push(repositoryIds);

          return Option.some({ accessToken: SANDBOX_TOKEN, expiresAt: new Date(0) });
        }),
    } as unknown as GithubCoding),
    Layer.succeed(CodingRuntimeScheduling, {
      resumeCommandWatches: () => Effect.void,
      scheduleCommandWatch: () => Effect.void,
    } as unknown as CodingRuntimeSchedulingService),
    CodingSandboxRuntime.Unavailable,
    Layer.succeed(CurrentUser, { memberId: "member-1", orgId: "org-1", userId: "user-1" }),
    Layer.succeed(CodingConversationContext, { conversationId: "conversation-1" }),
    Layer.succeed(CodingTouchedRepositories, touched),
  );

  return { created, creations, launches, scopes, touched, layer };
};

describe("startCommand", () => {
  it.effect("runs the command with a credential scoped to the open repositories", () => {
    const fixture = startFixture({ repositories: [secondRepositoryRow, repositoryRow] });

    return Effect.gen(function* () {
      const result = yield* startCommand({ command: "gh pr list", background: false });

      expect(result.status).toBe("running");
      expect(fixture.scopes).toStrictEqual([["123", "456"]]);

      const environment = fixture.launches[0]?.environment ?? {};
      expect(environment.GH_TOKEN).toBe(SANDBOX_TOKEN);
      expect(environment.GITHUB_TOKEN).toBe(SANDBOX_TOKEN);
      expect(environment).not.toHaveProperty("__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS");
      expect(
        JSON.parse(
          Buffer.from(environment.REINTERSECT_SENSITIVE_VALUES ?? "", "base64").toString("utf8"),
        ),
      ).toContain(SANDBOX_TOKEN);
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });

  it.effect("starts every sandbox with the Reintersect marker in its environment", () => {
    const fixture = startFixture();

    return Effect.gen(function* () {
      yield* startCommand({ command: "env", background: false });

      expect(fixture.creations).toHaveLength(1);
      expect(fixture.creations[0]?.environment).toStrictEqual(SANDBOX_BASE_ENVIRONMENT);
      expect(SANDBOX_BASE_ENVIRONMENT).toStrictEqual({ REINTERSECT: "1" });
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });

  it.scoped("allows preview hostnames when launching a Vite app without editing its config", () => {
    const fixture = startFixture({ previewRoot: "own-stack.reintersect.local" });

    return Effect.gen(function* () {
      yield* startCommand({ command: "pnpm dev", background: true });

      expect(fixture.launches[0]?.environment.__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS).toBe(
        ".own-stack.reintersect.local",
      );
    }).pipe(Effect.provide(fixture.layer));
  });

  it.scoped("preserves explicitly configured Vite allowed hosts", () => {
    const fixture = startFixture({
      previewRoot: "own-stack.reintersect.local",
      environment: { __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS: "custom.example.test" },
    });

    return Effect.gen(function* () {
      yield* startCommand({ command: "pnpm dev", background: true });

      expect(fixture.launches[0]?.environment.__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS).toBe(
        "custom.example.test",
      );
    }).pipe(Effect.provide(fixture.layer));
  });

  it.scoped("runs in the only open repository with its toolchain on PATH", () => {
    const fixture = startFixture();

    return Effect.gen(function* () {
      yield* startCommand({ command: "pnpm test", background: false });

      expect(fixture.launches[0]?.args[2]).toBe("/vercel/sandbox/repositories/acme-widget");
      expect(launchedCommand(fixture.launches[0])).toMatch(/^export PATH=/u);
      expect(fixture.created[0]).toMatchObject({ repositoryId: "repository-row" });
      expect(yield* Ref.get(fixture.touched)).toStrictEqual(
        new Map([["conversation-1", new Set(["123"])]]),
      );
    }).pipe(Effect.provide(fixture.layer));
  });

  it.scoped("runs at the sandbox root when the cwd leaves the open repository", () => {
    const fixture = startFixture();

    return Effect.gen(function* () {
      yield* startCommand({ command: "ls", cwd: "/reintersect/sandbox", background: false });

      expect(fixture.launches[0]?.args[2]).toBe("/vercel/sandbox");
      expect(launchedCommand(fixture.launches[0])).toBe("ls");
      expect(fixture.created[0]).toMatchObject({ repositoryId: undefined });
    }).pipe(Effect.provide(fixture.layer));
  });

  it.scoped("trims a padded cwd before resolving it", () => {
    const fixture = startFixture();

    return Effect.gen(function* () {
      yield* startCommand({ command: "ls", cwd: "  /reintersect/sandbox  ", background: false });

      expect(fixture.launches[0]?.args[2]).toBe("/vercel/sandbox");
    }).pipe(Effect.provide(fixture.layer));
  });

  it.scoped("runs at the sandbox root while several repositories are open", () => {
    const fixture = startFixture({ repositories: [repositoryRow, secondRepositoryRow] });

    return Effect.gen(function* () {
      yield* startCommand({ command: "ls", background: false });

      expect(fixture.launches[0]?.args[2]).toBe("/vercel/sandbox");
      expect(launchedCommand(fixture.launches[0])).toBe("ls");
    }).pipe(Effect.provide(fixture.layer));
  });

  it.scoped("fails before creating a command when the working directory is missing", () => {
    const fixture = startFixture({ directoryExitCode: 2 });

    return Effect.gen(function* () {
      const exit = yield* Effect.exit(
        startCommand({ command: "ls", cwd: "missing", background: false }),
      );

      expect(exit).toStrictEqual(
        Exit.fail(
          new CodingActionableError({
            code: "PATH_NOT_FOUND",
            path: "/reintersect/sandbox/repositories/acme-widget/missing",
            message: "The working directory was not found.",
            similarPaths: undefined,
            suggestedRecovery: "List the parent directory and pass an existing cwd.",
          }),
        ),
      );
      expect(fixture.created).toStrictEqual([]);
    }).pipe(Effect.provide(fixture.layer));
  });
});
