import type { VercelSandboxInstance } from "@reintersect/effect/services";
import { Buffer } from "node:buffer";
import { createId } from "@paralleldrive/cuid2";
import { Array, Effect, Option, Ref, Schedule, Schema, Stream } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { observeCommandSnapshot } from "#services/codingCommandObservation";
import { COMMAND_RUNNER_PATH } from "#services/codingCommandRunner";
import { CodingEnvironmentVariables } from "#services/codingEnvironmentVariables";
import { CodingWorkspaceCache, type CodingWorkspaceCacheResult } from "./codingWorkspaceCache";
import {
  DEFAULT_WORKSPACE_SETUP_TIMEOUT_SECONDS,
  decodeWorkspaceConfiguration,
  type WorkspaceConfiguration,
} from "./codingWorkspaceConfiguration";
import {
  repositoryToolchainRoot,
  shellQuote,
  visibleRuntimeText,
  withRepositoryToolchain,
} from "./codingWorkspaceHelpers";
import { OUTPUT_LIMIT } from "./codingWorkspaceTypes";

const SETUP_FAILURE_OUTPUT_LIMIT = 2 * 1024;

export class CodingWorkspaceSetupError extends Schema.TaggedError<CodingWorkspaceSetupError>()(
  "CodingWorkspaceSetupError",
  {
    message: Schema.String,
    operation: Schema.String,
    command: Schema.optional(Schema.String),
    output: Schema.optional(Schema.String),
  },
) {}

export interface WorkspaceSetupTarget {
  readonly onProgress?: (steps: ReadonlyArray<WorkspaceSetupStep>) => Effect.Effect<void>;
  readonly repositoryId: string;
  readonly repositoryPath: string;
  readonly sandbox: VercelSandboxInstance;
  readonly workspaceId: string;
}

export interface WorkspaceSetupStep {
  readonly command: string;
  readonly output: string;
  readonly state: "completed" | "failed";
}

export interface WorkspaceSetupResult {
  readonly cache: ReadonlyArray<CodingWorkspaceCacheResult>;
  readonly configuration: WorkspaceConfiguration | undefined;
  readonly steps: ReadonlyArray<WorkspaceSetupStep>;
  readonly warnings: ReadonlyArray<string>;
}

const PackageJsonSchema = Schema.Struct({ packageManager: Schema.optional(Schema.String) });

const versionFromPackageManager = (value: string) => {
  const match = /^([A-Za-z]+)@([^\s+]+)$/.exec(value.trim());
  return match === null ? undefined : { tool: match[1].toLowerCase(), version: match[2] };
};

const normalizeVersion = (version: string) =>
  version
    .trim()
    .replace(/^(?:Python\s+|v)/i, "")
    .split(/\s+/)[0];

const versionMatches = (actual: string, expected: string) => {
  const normalizedActual = normalizeVersion(actual);
  const normalizedExpected = normalizeVersion(expected);

  return (
    normalizedActual === normalizedExpected ||
    normalizedActual.startsWith(`${normalizedExpected}.`) ||
    normalizedExpected.startsWith(`${normalizedActual}.`)
  );
};

const provisionCommand = (root: string, tool: string, version: string) => {
  const manager = shellQuote(tool);
  const expected = shellQuote(version);
  const alreadyAvailable = `command -v ${manager} >/dev/null 2>&1 && ${manager} --version 2>/dev/null | sed 's/^v//' | grep -Fxq ${expected}`;
  const installations: Readonly<Record<string, string>> = {
    bun: `npm install --global --prefix ${shellQuote(root)} ${shellQuote(`bun@${version}`)}`,
    node: `npm install --global --prefix ${shellQuote(root)} ${shellQuote(`node@${version}`)}`,
    npm: `npm install --global --prefix ${shellQuote(root)} ${shellQuote(`npm@${version}`)}`,
    pnpm: `npm install --global --prefix ${shellQuote(root)} ${shellQuote(`pnpm@${version}`)}`,
    python: `uv python install --default --force --install-dir ${shellQuote(`${root}/python`)} ${shellQuote(version)}`,
    uv: `curl -LsSf ${shellQuote(`https://astral.sh/uv/${version}/install.sh`)} | env UV_INSTALL_DIR=${shellQuote(`${root}/bin`)} sh`,
    yarn: `npm install --global --prefix ${shellQuote(root)} ${shellQuote(`@yarnpkg/cli-dist@${version}`)}`,
  };
  const installation = installations[tool];

  return installation === undefined
    ? undefined
    : `if ${alreadyAvailable}; then exit 0; fi; mkdir -p -- ${shellQuote(`${root}/bin`)}; ${installation}`;
};

const readOptional = (sandbox: VercelSandboxInstance, path: string) =>
  sandbox.readFile({ path }).pipe(
    Effect.map(Option.some),
    Effect.catchTag("VercelSandboxFileNotFoundError", () => Effect.succeed(Option.none())),
  );

const nativePins = Effect.fn("codingWorkspaceSetup.nativePins")(function* (
  target: WorkspaceSetupTarget,
) {
  const candidates = yield* Effect.all({
    nodeVersion: readOptional(target.sandbox, `${target.repositoryPath}/.nvmrc`),
    nodeVersionFile: readOptional(target.sandbox, `${target.repositoryPath}/.node-version`),
    pythonVersion: readOptional(target.sandbox, `${target.repositoryPath}/.python-version`),
    packageJson: readOptional(target.sandbox, `${target.repositoryPath}/package.json`),
  });
  const filePin = (candidate: Option.Option<string>, tool: string) =>
    Option.match(candidate, {
      onNone: () => [],
      onSome: (version) => [{ tool, version: normalizeVersion(version.split("\n")[0]) }],
    });
  const packageJson = yield* Option.match(candidates.packageJson, {
    onNone: () => Effect.succeed(Option.none<Schema.Schema.Type<typeof PackageJsonSchema>>()),
    onSome: (content) =>
      Effect.try({ try: () => JSON.parse(content), catch: () => ({}) }).pipe(
        Effect.flatMap((parsed) =>
          Schema.decodeUnknown(PackageJsonSchema)(parsed).pipe(
            Effect.map(Option.some),
            Effect.orElseSucceed(() => Option.none()),
          ),
        ),
      ),
  });
  const packagePin = Option.match(packageJson, {
    onNone: () => [],
    onSome: ({ packageManager }) => {
      const pin =
        packageManager === undefined ? undefined : versionFromPackageManager(packageManager);
      return pin === undefined ? [] : [pin];
    },
  });
  const prioritized = [
    ...filePin(candidates.nodeVersionFile, "node"),
    ...filePin(candidates.nodeVersion, "node"),
    ...filePin(candidates.pythonVersion, "python"),
    ...packagePin,
  ].filter(({ version }) => /^\d/.test(version));

  return globalThis.Array.from(
    new Map(prioritized.map((pin) => [pin.tool, pin] as const)).values(),
  );
});

const toolCommand = (tool: string) => {
  const commands: Readonly<Record<string, string>> = {
    bun: "bun --version",
    node: "node --version",
    npm: "npm --version",
    pnpm: "pnpm --version",
    python: "python --version",
    uv: "uv --version",
    yarn: "yarn --version",
  };

  return commands[tool];
};

export class CodingWorkspaceSetup extends Effect.Service<CodingWorkspaceSetup>()(
  "@reintersect/background-jobs/CodingWorkspaceSetup",
  {
    effect: Effect.gen(function* () {
      const cache = yield* CodingWorkspaceCache;
      const environmentVariables = yield* CodingEnvironmentVariables;

      const prepare = Effect.fn("codingWorkspaceSetup.prepare")(function* (
        target: WorkspaceSetupTarget,
      ) {
        const configOption = yield* readOptional(
          target.sandbox,
          `${target.repositoryPath}/reintersect.toml`,
        );
        if (Option.isNone(configOption)) {
          return {
            cache: [],
            configuration: undefined,
            steps: [],
            warnings: [],
          } satisfies WorkspaceSetupResult;
        }
        const configuration = yield* decodeWorkspaceConfiguration(configOption.value);
        const timeoutSeconds =
          configuration.workspace?.timeout_seconds ?? DEFAULT_WORKSPACE_SETUP_TIMEOUT_SECONDS;
        return yield* Effect.gen(function* () {
          const pins = yield* nativePins(target);
          const explicitVersions: Readonly<Record<string, string>> =
            configuration.toolchain?.versions ?? {};
          yield* Effect.forEach(
            Object.entries(explicitVersions),
            ([tool, expected]) => {
              const pin = pins.find((candidate) => candidate.tool === tool);

              return pin !== undefined && !versionMatches(pin.version, expected)
                ? Effect.fail(
                    new CodingWorkspaceSetupError({
                      operation: "validate native pins",
                      message: `The ${tool} version in reintersect.toml doesn't match the version this repository pins.`,
                    }),
                  )
                : Effect.void;
            },
            { discard: true },
          );
          const { conversationId } = yield* CodingConversationContext;
          const includePersonal = yield* environmentVariables.personalAvailable(conversationId);
          const environment = yield* environmentVariables.effective({}, includePersonal);
          const steps = yield* Ref.make<ReadonlyArray<WorkspaceSetupStep>>([]);
          const toolchainRoot = repositoryToolchainRoot(target.repositoryId);

          const run = Effect.fn("codingWorkspaceSetup.command")(
            (operation: string, command: string) =>
              Effect.gen(function* () {
                const scopedCommand = withRepositoryToolchain(target.repositoryId, command);
                const runtimeCommandId = createId();
                const outputCursor = yield* Ref.make(0);
                const accumulatedOutput = yield* Ref.make("");

                const execution = yield* target.sandbox
                  .startCommand({
                    command: "node",
                    args: [
                      COMMAND_RUNNER_PATH,
                      runtimeCommandId,
                      target.repositoryPath,
                      Buffer.from(scopedCommand).toString("base64"),
                    ],
                    environment: {
                      ...environment.values,
                      REINTERSECT_SENSITIVE_VALUES: Buffer.from(
                        JSON.stringify(environment.sensitiveValues),
                      ).toString("base64"),
                    },
                    ownership: "foreground",
                    timeoutMs: timeoutSeconds * 1000,
                  })
                  .pipe(
                    Effect.mapError(
                      () =>
                        new CodingWorkspaceSetupError({
                          operation,
                          message: "A setup command couldn't start.",
                        }),
                    ),
                  );
                const observe = Effect.gen(function* () {
                  const cursor = yield* Ref.get(outputCursor);
                  const observation = yield* observeCommandSnapshot(
                    target.sandbox,
                    runtimeCommandId,
                    cursor,
                  );
                  yield* Ref.set(outputCursor, observation.cursor);
                  const current = yield* Ref.get(steps);
                  const appended = visibleRuntimeText(
                    observation.chunks.map(({ content }) => content).join(""),
                    environment.sensitiveValues,
                  );
                  const output = yield* Ref.updateAndGet(accumulatedOutput, (existing) =>
                    `${existing}${appended}`.slice(-OUTPUT_LIMIT),
                  );
                  if (appended !== "" || observation.status !== null) {
                    yield* target.onProgress?.([
                      ...current,
                      {
                        command: visibleRuntimeText(command, environment.sensitiveValues),
                        output,
                        state: "completed",
                      },
                    ]) ?? Effect.void;
                  }
                  if (observation.status !== null) return observation;

                  const providerCommand = yield* target.sandbox.getCommand(execution.id);
                  return providerCommand.status === "finished"
                    ? yield* new CodingWorkspaceSetupError({
                        operation,
                        message: "A setup command stopped without reporting a result.",
                      })
                    : observation;
                });
                const observation = yield* Stream.repeatEffectWithSchedule(
                  observe,
                  Schedule.spaced("500 millis"),
                ).pipe(
                  Stream.filter(({ status }) => status !== null),
                  Stream.runHead,
                  Effect.flatMap(
                    Option.match({
                      onNone: () =>
                        Effect.fail(
                          new CodingWorkspaceSetupError({
                            operation,
                            message: "A setup command stopped without reporting a result.",
                          }),
                        ),
                      onSome: Effect.succeed,
                    }),
                  ),
                );
                const recordStep = (state: WorkspaceSetupStep["state"]) =>
                  Effect.gen(function* () {
                    const output = yield* Ref.get(accumulatedOutput);
                    const visibleCommand = visibleRuntimeText(command, environment.sensitiveValues);
                    yield* Ref.update(steps, (current) => [
                      ...current,
                      { command: visibleCommand, output, state },
                    ]);
                    yield* target.onProgress?.(yield* Ref.get(steps)) ?? Effect.void;

                    return { command: visibleCommand, output };
                  });
                if (observation.status?.exitCode !== 0) {
                  const failed = yield* recordStep("failed");

                  return yield* new CodingWorkspaceSetupError({
                    operation,
                    message: "A setup command failed.",
                    command: failed.command,
                    output: failed.output.slice(-SETUP_FAILURE_OUTPUT_LIMIT),
                  });
                }
                const { output } = yield* recordStep("completed");

                return { output };
              }).pipe(Effect.scoped),
          );

          yield* target.onProgress?.([]) ?? Effect.void;

          const { toolchain } = configuration;
          const requestedTools = [
            ...new Set([...(toolchain?.tools ?? []), ...pins.map(({ tool }) => tool)]),
          ];
          const requestedVersions = new Map(
            [
              ...Object.entries(explicitVersions)
                .filter(([tool]) => requestedTools.includes(tool))
                .map(([tool, version]) => ({ tool, version })),
              ...pins,
            ].map(({ tool, version }) => [tool, version] as const),
          );
          yield* Effect.forEach(
            requestedTools,
            (tool) => {
              const version = requestedVersions.get(tool);
              const command =
                version === undefined ? undefined : provisionCommand(toolchainRoot, tool, version);

              return command === undefined ? Effect.void : run("provision tool", command);
            },
            { discard: true },
          );

          if (toolchain?.system_packages !== undefined && toolchain.system_packages.length > 0) {
            yield* run(
              "install system packages",
              `sudo apt-get update && sudo apt-get install -y --no-install-recommends ${toolchain.system_packages.map((name) => `'${name.replaceAll("'", "'\"'\"'")}'`).join(" ")}`,
            );
          }
          yield* Effect.forEach(
            toolchain?.setup ?? [],
            (command) => run("run toolchain setup", command),
            {
              discard: true,
            },
          );

          const cacheResults = yield* cache.restore(
            {
              repositoryId: target.repositoryId,
              repositoryPath: target.repositoryPath,
              sandbox: target.sandbox,
              workspaceId: target.workspaceId,
            },
            configuration.cache ?? [],
          );
          const warnings = Array.dedupe(
            cacheResults.flatMap(({ warning }) => (warning === undefined ? [] : [warning])),
          );

          if (
            configuration.docker?.images !== undefined &&
            configuration.docker.images.length > 0
          ) {
            yield* run(
              "start Docker",
              [
                "if ! command -v docker >/dev/null 2>&1; then",
                "sudo apt-get update",
                "sudo env DEBIAN_FRONTEND=noninteractive apt-get install -y docker.io",
                "fi",
                "if ! sudo docker info >/dev/null 2>&1; then",
                "sudo sh -c 'nohup dockerd >/tmp/reintersect-dockerd.log 2>&1 &'",
                "for attempt in $(seq 1 30); do",
                "sudo docker info >/dev/null 2>&1 && break",
                "sleep 1",
                "done",
                "fi",
                "sudo docker info >/dev/null",
              ].join("\n"),
            );
            yield* Effect.forEach(
              configuration.docker.images,
              (image) =>
                run(
                  "pull Docker image",
                  `sudo docker pull -- '${image.replaceAll("'", "'\"'\"'")}'`,
                ),
              { discard: true },
            );
          }
          yield* Effect.forEach(
            configuration.workspace?.init ?? [],
            (command) => run("initialize workspace", command),
            {
              discard: true,
            },
          );

          const validatedTools = yield* Effect.forEach(
            requestedTools,
            (tool) => {
              const command = toolCommand(tool);
              return command === undefined
                ? Effect.fail(
                    new CodingWorkspaceSetupError({
                      operation: "validate tools",
                      message: `This coding environment doesn't provide the tool ${tool}.`,
                    }),
                  )
                : run("validate tools", `command -v '${tool}' >/dev/null && ${command}`);
            },
            { discard: false },
          );

          yield* Effect.forEach(
            validatedTools,
            (result, index) => {
              const tool = requestedTools[index];
              const expected =
                explicitVersions[tool] ?? pins.find((pin) => pin.tool === tool)?.version;
              return expected === undefined || versionMatches(result.output, expected)
                ? Effect.void
                : Effect.fail(
                    new CodingWorkspaceSetupError({
                      operation: "validate native pins",
                      message: `This coding environment doesn't provide ${tool} version ${expected}.`,
                    }),
                  );
            },
            { discard: true },
          );

          return {
            cache: cacheResults,
            configuration,
            steps: yield* Ref.get(steps),
            warnings,
          } satisfies WorkspaceSetupResult;
        }).pipe(
          Effect.timeoutFail({
            duration: `${timeoutSeconds} seconds`,
            onTimeout: () =>
              new CodingWorkspaceSetupError({
                operation: "workspace setup",
                message: "Repository setup ran out of time.",
              }),
          }),
        );
      });

      return { prepare };
    }),
  },
) {}
