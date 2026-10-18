import { Buffer } from "node:buffer";
import { describe, expect, it } from "@effect/vitest";
import {
  CurrentUser,
  VercelSandboxFileNotFoundError,
  type VercelSandboxInstance,
} from "@reintersect/effect/services";
import { Effect, Layer } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { CodingEnvironmentVariables } from "#services/codingEnvironmentVariables";
import { CodingWorkspaceCache, type CodingWorkspaceCacheResult } from "./codingWorkspaceCache";
import {
  CodingWorkspaceSetup,
  type WorkspaceSetupStep,
  type WorkspaceSetupTarget,
} from "./codingWorkspaceSetup";

interface RecordedCommand {
  readonly command: string;
  readonly environment: Readonly<Record<string, string>> | undefined;
  readonly timeoutMs: number | undefined;
}

interface SandboxFixture {
  readonly commands: Array<RecordedCommand>;
  readonly sandbox: VercelSandboxInstance;
}

const repositoryPath = "/reintersect/sandbox/repositories/example";

const commandOutput = (command: string, nodeVersion: string | undefined) => {
  if (command.includes("node --version")) return nodeVersion ?? "v24.18.0";
  if (command.includes("pnpm --version")) return "11.15.1";
  if (command.includes("yarn --version")) return "4.5.0";
  if (command.includes("echo /reintersect/sandbox super-secret")) {
    return "cwd=/reintersect/sandbox super-secret";
  }
  return "ok";
};

interface SandboxOptions {
  readonly failingCommand?: string;
  readonly nodeVersion?: string;
}

const makeSandbox = (
  files: Readonly<Record<string, string>>,
  options: SandboxOptions = {},
): SandboxFixture => {
  const commands: Array<RecordedCommand> = [];
  const commandFiles = new Map<string, string | Uint8Array>();
  const sandbox = {
    id: "sandbox-1",
    readFile: ({ path }: { readonly path: string }) => {
      const content = commandFiles.get(path) ?? files[path];
      return content === undefined
        ? Effect.fail(
            new VercelSandboxFileNotFoundError({
              operation: "filesystem.read",
              resourceId: path,
              message: "The sandbox file was not found.",
            }),
          )
        : Effect.succeed(content);
    },
    readBinaryFile: ({ path }: { readonly path: string }) => {
      const content = commandFiles.get(path);
      return content === undefined
        ? Effect.fail(
            new VercelSandboxFileNotFoundError({
              operation: "filesystem.read",
              resourceId: path,
              message: "The sandbox file was not found.",
            }),
          )
        : Effect.succeed(Buffer.from(content));
    },
    startCommand: ({
      args,
      environment,
      timeoutMs,
    }: {
      readonly args: ReadonlyArray<string>;
      readonly environment?: Readonly<Record<string, string>>;
      readonly timeoutMs?: number;
    }) => {
      const [, runtimeCommandId = "", , encodedCommand = ""] = args;
      const command = Buffer.from(encodedCommand, "base64").toString("utf8");
      commands.push({ command, environment, timeoutMs });
      const output = commandOutput(command, options.nodeVersion);
      const directory = `/reintersect/sandbox/.reintersect/commands/${runtimeCommandId}`;
      commandFiles.set(
        `${directory}/output.ndjson`,
        `${JSON.stringify({ stream: "stdout", data: Buffer.from(output).toString("base64") })}\n`,
      );
      const exitCode =
        options.failingCommand !== undefined && command.includes(options.failingCommand) ? 1 : 0;
      commandFiles.set(`${directory}/status.json`, JSON.stringify({ exitCode, signal: null }));

      return Effect.succeed({ id: `command-${commands.length}` });
    },
    getCommand: () => Effect.succeed({ status: "finished" }),
    executeCommand: ({
      command,
      environment,
      timeoutMs,
    }: {
      readonly command: string;
      readonly environment?: Readonly<Record<string, string>>;
      readonly timeoutMs?: number;
    }) => {
      const snapshot = /tail -c \+(\d+) -- '([^']+)'/.exec(command);
      if (snapshot !== null) {
        const offset = Number(snapshot[1]) - 1;
        const outputPath = snapshot[2] ?? "";
        const statusPath = outputPath.replace(/output\.ndjson$/, "status.json");
        const outputContent = commandFiles.get(outputPath);
        const bytes = outputContent === undefined ? Buffer.alloc(0) : Buffer.from(outputContent);
        const encoded = bytes.subarray(Math.min(offset, bytes.length)).toString("base64");
        const statusContent = commandFiles.get(statusPath) ?? "";
        const stdout = `${encoded}\n===\n${statusContent}`;

        return Effect.succeed({
          commandId: "observe",
          exitCode: 0,
          output: stdout,
          stderr: "",
          stdout,
        });
      }

      commands.push({ command, environment, timeoutMs });
      const stdout = commandOutput(command, options.nodeVersion);
      const result = {
        commandId: `command-${commands.length}`,
        exitCode: 0,
        output: stdout,
        stderr: "",
        stdout,
      };
      return Effect.succeed(result);
    },
  } as unknown as VercelSandboxInstance;

  return { commands, sandbox };
};

const setupLayer = (
  cacheResults: ReadonlyArray<CodingWorkspaceCacheResult> = [],
  restored: WorkspaceSetupTarget[] = [],
) =>
  CodingWorkspaceSetup.Default.pipe(
    Layer.provide(
      Layer.mergeAll(
        Layer.succeed(CurrentUser, {
          memberId: "member-1",
          orgId: "workspace-1",
          userId: "user-1",
        }),
        Layer.succeed(CodingWorkspaceCache, {
          restore: (target: WorkspaceSetupTarget) =>
            Effect.sync(() => {
              restored.push(target);
              return cacheResults;
            }),
          save: () => Effect.succeed([]),
        } as unknown as CodingWorkspaceCache),
        Layer.succeed(CodingEnvironmentVariables, {
          effective: () =>
            Effect.succeed({
              names: ["API_KEY"],
              personalIncluded: true,
              sensitiveEnvironment: { API_KEY: "super-secret" },
              sensitiveValues: ["super-secret"],
              values: { API_KEY: "super-secret" },
            }),
          personalAvailable: () => Effect.succeed(true),
        } as unknown as CodingEnvironmentVariables),
      ),
    ),
  );

const runWithSandbox = (
  files: Readonly<Record<string, string>>,
  options: SandboxOptions & {
    readonly cacheResults?: ReadonlyArray<CodingWorkspaceCacheResult>;
    readonly bypassCache?: boolean;
    readonly restored?: WorkspaceSetupTarget[];
    readonly onProgress?: (steps: ReadonlyArray<WorkspaceSetupStep>) => Effect.Effect<void>;
  } = {},
) => {
  const fixture = makeSandbox(files, options);
  const effect = Effect.gen(function* () {
    const service = yield* CodingWorkspaceSetup;
    return yield* service.prepare({
      repositoryId: "repository-1",
      repositoryPath,
      sandbox: fixture.sandbox,
      workspaceId: "workspace-1",
      onProgress: options.onProgress,
      bypassCache: options.bypassCache,
    });
  }).pipe(
    Effect.scoped,
    Effect.provide(setupLayer(options.cacheResults, options.restored)),
    Effect.provideService(CodingConversationContext, { conversationId: "conversation-1" }),
    Effect.provideService(CurrentUser, {
      memberId: "member-1",
      orgId: "workspace-1",
      userId: "user-1",
    }),
  );
  return { effect, fixture };
};

describe("CodingWorkspaceSetup", () => {
  it.effect("runs setup, package-manager activation, initialization, and validation in order", () =>
    Effect.gen(function* () {
      const { effect, fixture } = runWithSandbox({
        [`${repositoryPath}/reintersect.toml`]: `version = 1

[toolchain]
tools = ["pnpm"]
setup = ["echo setup"]

[workspace]
init = ["echo init"]`,
        [`${repositoryPath}/package.json`]: JSON.stringify({ packageManager: "pnpm@11.15.1" }),
      });

      const result = yield* effect;
      const commands = fixture.commands.map(({ command }) => command);

      expect(commands[0]).toContain("command -v 'pnpm'");
      expect(commands[0]).toContain("npm install --global --prefix");
      expect(commands[0]).toContain("'pnpm@11.15.1'");
      expect(commands[1]).toContain("echo setup");
      expect(commands[2]).toContain("echo init");
      expect(commands[3]).toContain("command -v 'pnpm' >/dev/null && pnpm --version");
      expect(result.steps.map(({ command }) => command)).toEqual([
        expect.stringContaining("pnpm@11.15.1"),
        "echo setup",
        "echo init",
        "command -v 'pnpm' >/dev/null && pnpm --version",
      ]);
    }),
  );

  it.effect("provisions explicit versions only for requested or natively pinned tools", () =>
    Effect.gen(function* () {
      const { effect, fixture } = runWithSandbox({
        [`${repositoryPath}/reintersect.toml`]: `version = 1

[toolchain]
tools = ["pnpm"]
versions = { npm = "11.6.2", pnpm = "11.15.1", yarn = "1.22.22" }`,
        [`${repositoryPath}/package.json`]: JSON.stringify({ packageManager: "pnpm@11.15.1" }),
      });

      yield* effect;
      const commands = fixture.commands.map(({ command }) => command);

      expect(commands).toHaveLength(2);
      expect(commands[0]).toContain("'pnpm@11.15.1'");
      expect(commands.join("\n")).not.toContain("'npm@11.6.2'");
      expect(commands.join("\n")).not.toContain("'@yarnpkg/cli-dist@1.22.22'");
    }),
  );

  it.effect("reuses the daemon acquisition already booted instead of booting again", () =>
    Effect.gen(function* () {
      const { effect, fixture } = runWithSandbox({
        [`${repositoryPath}/reintersect.toml`]: `version = 1

[docker]
images = ["postgres:17-alpine"]`,
      });

      yield* effect;
      const commands = fixture.commands.map(({ command }) => command);

      expect(commands).toHaveLength(2);
      expect(commands[0]).toMatch(/; docker info >\/dev\/null$/);
      expect(commands[0]).not.toContain("boot.sh");
      expect(commands[1]).toContain("docker pull -- 'postgres:17-alpine'");
      expect(commands[1]).not.toContain("sudo");
    }),
  );

  it.effect("trusts the image manifest instead of validating an unpinned image tool", () =>
    Effect.gen(function* () {
      const { effect, fixture } = runWithSandbox({
        [`${repositoryPath}/reintersect.toml`]: `version = 1

[toolchain]
tools = ["node"]`,
      });
      const result = yield* effect;

      expect(fixture.commands).toEqual([]);
      expect(result.steps).toEqual([]);
    }),
  );

  it.effect("passes configured environment to setup commands and redacts it from steps", () =>
    Effect.gen(function* () {
      const { effect, fixture } = runWithSandbox({
        [`${repositoryPath}/reintersect.toml`]: `version = 1

[toolchain]
setup = ["echo super-secret"]`,
      });
      const result = yield* effect;

      expect(fixture.commands[0]?.environment).toMatchObject({ API_KEY: "super-secret" });
      expect(fixture.commands[0]?.environment?.REINTERSECT_SENSITIVE_VALUES).not.toContain(
        "super-secret",
      );
      expect(result.steps[0]?.command).toBe("echo [Redacted]");
      expect(result.steps[0]?.output).not.toContain("super-secret");
    }),
  );

  it.effect("presents setup commands and output through the public sandbox root", () =>
    Effect.gen(function* () {
      const { effect } = runWithSandbox({
        [`${repositoryPath}/reintersect.toml`]: `version = 1

[toolchain]
setup = ["echo /reintersect/sandbox super-secret"]`,
      });
      const result = yield* effect;

      expect(result.steps[0]).toMatchObject({
        command: "echo /reintersect/sandbox [Redacted]",
        output: "cwd=/reintersect/sandbox [Redacted]",
      });
    }),
  );

  it.effect("prefers the .nvmrc pin when native node pins conflict", () =>
    Effect.gen(function* () {
      const { effect, fixture } = runWithSandbox(
        {
          [`${repositoryPath}/reintersect.toml`]: "version = 1",
          [`${repositoryPath}/.nvmrc`]: "20.0.0",
          [`${repositoryPath}/.node-version`]: "21.0.0",
        },
        { nodeVersion: "v20.0.0" },
      );

      yield* effect;
      const commands = fixture.commands.map(({ command }) => command);

      expect(commands.join("\n")).toContain(`"node-$node_os-$node_arch"'@20.0.0'`);
      expect(commands.join("\n")).not.toContain("'@21.0.0'");
    }),
  );

  it.effect("prefers the packageManager pin over version files", () =>
    Effect.gen(function* () {
      const { effect, fixture } = runWithSandbox(
        {
          [`${repositoryPath}/reintersect.toml`]: "version = 1",
          [`${repositoryPath}/.nvmrc`]: "20.0.0",
          [`${repositoryPath}/package.json`]: JSON.stringify({ packageManager: "pnpm@11.15.1" }),
        },
        { nodeVersion: "v20.0.0" },
      );

      yield* effect;
      const commands = fixture.commands.map(({ command }) => command);

      expect(commands.join("\n")).toContain("'pnpm@11.15.1'");
    }),
  );

  it.effect("reads a Corepack packageManager pin that carries a hash", () =>
    Effect.gen(function* () {
      const { effect, fixture } = runWithSandbox({
        [`${repositoryPath}/reintersect.toml`]: "version = 1",
        [`${repositoryPath}/package.json`]: JSON.stringify({
          packageManager: "yarn@4.5.0+sha512.0b9bd7a1",
        }),
      });

      yield* effect;
      const commands = fixture.commands.map(({ command }) => command);

      expect(commands.join("\n")).toContain("'@yarnpkg/cli-dist@4.5.0'");
    }),
  );

  it.effect("ignores alias version pins instead of failing setup", () =>
    Effect.gen(function* () {
      const { effect, fixture } = runWithSandbox({
        [`${repositoryPath}/reintersect.toml`]: "version = 1",
        [`${repositoryPath}/.nvmrc`]: "lts/iron",
      });

      const result = yield* effect;

      expect(result.steps).toEqual([]);
      expect(fixture.commands).toHaveLength(0);
    }),
  );

  it.effect("reports when the managed image lacks a pinned version", () =>
    Effect.gen(function* () {
      const { effect } = runWithSandbox(
        {
          [`${repositoryPath}/reintersect.toml`]: `version = 1

[toolchain]
tools = ["node"]`,
          [`${repositoryPath}/.nvmrc`]: "20.0.0",
        },
        { nodeVersion: "v24.18.0" },
      );
      const result = yield* Effect.either(effect);

      expect(result).toMatchObject({
        _tag: "Left",
        left: {
          _tag: "CodingWorkspaceSetupError",
          message: "This coding environment doesn't provide node version 20.0.0.",
        },
      });
    }),
  );

  it.effect("rejects an explicit version that conflicts with a native pin", () =>
    Effect.gen(function* () {
      const { effect } = runWithSandbox(
        {
          [`${repositoryPath}/reintersect.toml`]: `version = 1

[toolchain]
tools = ["node"]
versions = { node = "20.0.0" }`,
          [`${repositoryPath}/.nvmrc`]: "21.0.0",
        },
        { nodeVersion: "v21.0.0" },
      );
      const result = yield* Effect.either(effect);

      expect(result).toMatchObject({
        _tag: "Left",
        left: {
          _tag: "CodingWorkspaceSetupError",
          operation: "validate native pins",
          message:
            "The node version in reintersect.toml doesn't match the version this repository pins.",
        },
      });
    }),
  );

  it.effect("records a failed step and carries its command and output in the error", () =>
    Effect.gen(function* () {
      const seen: Array<ReadonlyArray<WorkspaceSetupStep>> = [];
      const { effect } = runWithSandbox(
        {
          [`${repositoryPath}/reintersect.toml`]: `version = 1

[workspace]
init = ["echo init", "exit 7"]`,
        },
        {
          failingCommand: "exit 7",
          onProgress: (steps) =>
            Effect.sync(() => {
              seen.push(steps);
            }),
        },
      );
      const result = yield* Effect.either(effect);

      expect(result).toMatchObject({
        _tag: "Left",
        left: {
          _tag: "CodingWorkspaceSetupError",
          operation: "initialize workspace",
          command: "exit 7",
          output: "ok",
        },
      });
      expect(seen.at(-1)).toMatchObject([
        { command: "echo init", state: "completed" },
        { command: "exit 7", state: "failed", output: "ok" },
      ]);
    }),
  );

  it.effect("passes the configured setup timeout to every setup command", () =>
    Effect.gen(function* () {
      const { effect, fixture } = runWithSandbox({
        [`${repositoryPath}/reintersect.toml`]: `version = 1

[toolchain]
setup = ["echo setup"]

[workspace]
timeout_seconds = 42`,
      });
      const result = yield* effect;

      expect(result.steps[0]?.command).toBe("echo setup");
      expect(result.steps[0]).toBeDefined();
      expect(fixture.commands.every(({ timeoutMs }) => timeoutMs === 42_000)).toBe(true);
    }),
  );

  it.effect("reports one warning for a shared cache mount failure", () =>
    Effect.gen(function* () {
      const { effect } = runWithSandbox(
        {
          [`${repositoryPath}/reintersect.toml`]: `version = 1

[[cache]]
name = "pnpm"
paths = ["node_modules/.pnpm"]

[[cache]]
name = "turbo"
paths = [".turbo"]`,
        },
        {
          cacheResults: [
            {
              cacheName: "pnpm",
              state: "warning",
              warning: "The build cache couldn't be opened, so setup ran without it.",
            },
            {
              cacheName: "turbo",
              state: "warning",
              warning: "The build cache couldn't be opened, so setup ran without it.",
            },
          ],
        },
      );

      const result = yield* effect;

      expect(result.warnings).toEqual([
        "The build cache couldn't be opened, so setup ran without it.",
      ]);
    }),
  );
});

describe("cache setup outcomes", () => {
  it.effect("passes bypass to restore while still running initialization", () =>
    Effect.gen(function* () {
      const restored: WorkspaceSetupTarget[] = [];
      const cacheResults: CodingWorkspaceCacheResult[] = [
        { cacheName: "build", state: "skipped", reason: "model_bypass" },
      ];
      const { effect, fixture } = runWithSandbox(
        {
          [`${repositoryPath}/reintersect.toml`]:
            'version = 1\n[workspace]\ninit = ["echo initialize"]\n[[cache]]\nname = "build"\npaths = ["build"]',
        },
        { bypassCache: true, restored, cacheResults },
      );
      const result = yield* effect;

      expect(restored[0]?.bypassCache).toBe(true);
      expect(fixture.commands.some(({ command }) => command.includes("echo initialize"))).toBe(
        true,
      );
      expect(result.cache).toEqual(cacheResults);
    }),
  );

  it.effect("preserves structured size-limit outcomes without failing setup", () =>
    Effect.gen(function* () {
      const cacheResults: CodingWorkspaceCacheResult[] = [
        {
          cacheName: "build",
          state: "skipped",
          reason: "size_limit",
          bytes: 12_000_000_000,
          durationMilliseconds: 50,
        },
      ];
      const { effect } = runWithSandbox(
        {
          [`${repositoryPath}/reintersect.toml`]:
            'version = 1\n[[cache]]\nname = "build"\npaths = ["build"]',
        },
        { cacheResults },
      );
      expect((yield* effect).cache).toEqual(cacheResults);
    }),
  );
});
