import type { VercelSandboxInstance } from "@reintersect/effect/services";
import { Array, Effect, Option, Ref, Schema } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { CodingEnvironmentVariables } from "#services/codingEnvironmentVariables";
import { executeSetupDag } from "./codingSetupDag";
import { CodingWorkspaceCache, type CodingWorkspaceCacheResult } from "./codingWorkspaceCache";
import {
  DEFAULT_WORKSPACE_SETUP_TIMEOUT_SECONDS,
  decodeWorkspaceConfiguration,
} from "./codingWorkspaceConfiguration";
import { workspaceScriptResources } from "./codingWorkspaceScriptConfiguration";
import { makeSetupCommandRunner } from "./codingWorkspaceSetupCommand";
import { buildWorkspaceSetupDag, setupVersionMatches } from "./codingWorkspaceSetupPlan";
import {
  CodingWorkspaceSetupError,
  type WorkspaceSetupResult,
  type WorkspaceSetupTarget,
} from "./codingWorkspaceSetupTypes";

export {
  CodingWorkspaceSetupError,
  type WorkspaceSetupResult,
  type WorkspaceSetupStep,
  type WorkspaceSetupTarget,
} from "./codingWorkspaceSetupTypes";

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

const readOptional = (sandbox: VercelSandboxInstance, path: string) =>
  sandbox.readFile({ path }).pipe(
    Effect.map(Option.some),
    Effect.catchTag("VercelSandboxFileNotFoundError", () => Effect.succeed(Option.none())),
  );

const nativePins = Effect.fn("codingWorkspaceSetup.nativePins")(function* (
  target: WorkspaceSetupTarget,
) {
  const candidates = yield* Effect.all(
    {
      nodeVersion: readOptional(target.sandbox, `${target.repositoryPath}/.nvmrc`),
      nodeVersionFile: readOptional(target.sandbox, `${target.repositoryPath}/.node-version`),
      pythonVersion: readOptional(target.sandbox, `${target.repositoryPath}/.python-version`),
      packageJson: readOptional(target.sandbox, `${target.repositoryPath}/package.json`),
    },
    { concurrency: 4 },
  );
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
          const { conversationId } = yield* CodingConversationContext;

          const { pins, environment } = yield* Effect.all(
            {
              pins: nativePins(target),
              environment: environmentVariables
                .personalAvailable(conversationId)
                .pipe(
                  Effect.flatMap((includePersonal) =>
                    environmentVariables.effective({}, includePersonal),
                  ),
                ),
            },
            { concurrency: 2 },
          );
          const explicitVersions: Readonly<Record<string, string>> =
            configuration.toolchain?.versions ?? {};
          yield* Effect.forEach(
            Object.entries(explicitVersions),
            ([tool, expected]) => {
              const pin = pins.find((candidate) => candidate.tool === tool);

              return pin !== undefined && !setupVersionMatches(pin.version, expected)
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
          const commandRunner = yield* makeSetupCommandRunner({
            target,
            environment,
            timeoutSeconds,
          });
          const cacheResults = yield* Ref.make<ReadonlyArray<CodingWorkspaceCacheResult>>([]);

          const requestedTools = [
            ...new Set([
              ...workspaceScriptResources(configuration).tools,
              ...pins.map(({ tool }) => tool),
            ]),
          ];
          const requestedVersions = new Map(
            [
              ...Object.entries(explicitVersions)
                .filter(([tool]) => requestedTools.includes(tool))
                .map(([tool, version]) => ({ tool, version })),
              ...pins,
            ].map(({ tool, version }) => [tool, version] as const),
          );
          const dag = buildWorkspaceSetupDag({
            configuration,
            repositoryId: target.repositoryId,
            requestedTools,
            requestedVersions,
            run: commandRunner.run,
            restoreCache: cache
              .restore(
                {
                  bypassCache: target.bypassCache,
                  repositoryId: target.repositoryId,
                  repositoryPath: target.repositoryPath,
                  sandbox: target.sandbox,
                  workspaceId: target.workspaceId,
                },
                configuration.cache ?? [],
              )
              .pipe(Effect.flatMap((results) => Ref.set(cacheResults, results))),
          });

          yield* executeSetupDag(dag);
          const restored = yield* Ref.get(cacheResults);

          return {
            cache: restored,
            configuration,
            steps: yield* commandRunner.steps,
            warnings: Array.dedupe(
              restored.flatMap(({ warning }) => (warning === undefined ? [] : [warning])),
            ),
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
