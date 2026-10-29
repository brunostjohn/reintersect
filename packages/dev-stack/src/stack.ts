import { Clock, Duration, Effect, Exit, Option, Schedule, Schema } from "effect";
import { compose, readCompose, registerAliases, unregisterAliases, waitFor } from "#compose";
import { createPrismaEnvironment, createStackEnvironment } from "#environment";
import { validatePorts } from "#ports";
import { runCommand } from "#process";
import { completeStackPreparation, leaseStack, releaseStack } from "#registry";
import { setStackDataInitialized } from "#registry-data";
import { clearStackLifecycle } from "#registry-lifecycle";
import { currentStackSource } from "#source";
import {
  StackCommandError,
  StackConfigurationError,
  type StackLease,
  type StackRuntime,
} from "#types";

export interface ProvisionOptions {
  readonly recreate?: boolean;
  readonly snapshot?: string;
}

const PSQL_CONNECTION_FAILED = 2;

const POSTGRES_PROBE_RETRY = Schedule.spaced(Duration.millis(500)).pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(60)),
);

const prepareData = Effect.fn("devStack.prepareData")(function* (
  runtime: StackRuntime,
  lease: StackLease,
  options: ProvisionOptions,
) {
  const environment = createPrismaEnvironment(lease, runtime.environment);
  const existingTables = yield* readCompose(runtime, lease, [
    "exec",
    "-T",
    "postgres",
    "psql",
    "-U",
    "postgres",
    "-d",
    "postgres",
    "-Atc",
    "SELECT EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public')",
  ]).pipe(
    Effect.retry({
      schedule: POSTGRES_PROBE_RETRY,
      while: (error) =>
        error._tag === "StackCommandError" && error.exitCode === PSQL_CONNECTION_FAILED,
    }),
    Effect.map((output) => output.trim()),
    Effect.flatMap(Schema.decodeUnknown(Schema.Literal("t", "f"))),
    Effect.catchTag(
      "ParseError",
      () =>
        new StackConfigurationError({
          message: "Database initialization probe returned an invalid result",
        }),
    ),
  );
  if (existingTables === "t" && !lease.dataInitialized && !options.snapshot) {
    return yield* new StackConfigurationError({
      message:
        "Database initialization did not complete. Existing data was preserved; inspect the failed seed or restore before explicitly resetting this stack.",
    });
  }
  if (existingTables === "f" || options.snapshot) {
    yield* setStackDataInitialized({ runtime, lease, initialized: false });
  }

  yield* runCommand({
    command: "pnpm",
    args: ["exec", "turbo", "run", "db:generate", "--filter", "@reintersect/database"],
    cwd: runtime.cwd,
    environment,
  });
  yield* runCommand({
    command: "pnpm",
    args: ["--filter", "@reintersect/database", "db:extensions"],
    cwd: runtime.cwd,
    environment,
  });
  yield* runCommand({
    command: "pnpm",
    args: [
      "--filter",
      "@reintersect/database",
      "exec",
      "prisma",
      "db",
      "push",
      "--accept-data-loss",
    ],
    cwd: runtime.cwd,
    environment,
  });
  yield* runCommand({
    command: "pnpm",
    args: ["--filter", "@reintersect/database", "db:objects:apply"],
    cwd: runtime.cwd,
    environment,
  });
  if (!options.snapshot && existingTables === "t") return;

  if (!options.snapshot) {
    yield* runCommand({
      command: "pnpm",
      args: ["--filter", "@reintersect/database", "exec", "prisma", "db", "seed"],
      cwd: runtime.cwd,
      environment,
    });
    yield* runCommand({
      command: "pnpm",
      args: ["--filter", "@reintersect/background-jobs", "db:seed:activity"],
      cwd: runtime.cwd,
      environment,
    });
    return yield* setStackDataInitialized({ runtime, lease, initialized: true });
  }

  yield* runCommand({
    command: "pnpm",
    args: [
      "--filter",
      "@reintersect/backend",
      "snapshot:restore",
      "--",
      "--snapshot",
      options.snapshot,
    ],
    cwd: runtime.cwd,
    environment: createStackEnvironment(lease, runtime.environment),
  });
  yield* runCommand({
    command: "pnpm",
    args: ["--filter", "@reintersect/database", "db:seed:model-auth"],
    cwd: runtime.cwd,
    environment,
  });
  yield* setStackDataInitialized({ runtime, lease, initialized: true });
});

const provisionStack = Effect.fn("devStack.provisionStack")(function* (
  runtime: StackRuntime,
  lease: StackLease,
  options: ProvisionOptions,
) {
  yield* compose(runtime, lease, [
    "up",
    "-d",
    "redis",
    "postgres",
    "meilisearch",
    "toxiproxy",
    "toxiproxy-init",
  ]);
  yield* waitFor(runtime, lease, [
    `tcp:127.0.0.1:${lease.ports.dev.postgres}`,
    `tcp:127.0.0.1:${lease.ports.dev.redis}`,
    `tcp:127.0.0.1:${lease.ports.dev.meilisearch}`,
  ]);
  yield* prepareData(runtime, lease, options);
  yield* compose(runtime, lease, ["up", "-d", "--no-deps", "zero-cache"]);

  const environment = createStackEnvironment(lease, runtime.environment);
  yield* runCommand({
    command: "pnpm",
    args: ["--filter", "@reintersect/backend", "meili:setup"],
    cwd: runtime.cwd,
    environment: options.snapshot
      ? { ...environment, MEILISEARCH_SKIP_MIGRATE: "true" }
      : environment,
  });
  if (options.snapshot) {
    yield* runCommand({
      command: "pnpm",
      args: ["--filter", "@reintersect/background-jobs", "search:rebuild"],
      cwd: runtime.cwd,
      environment,
    });
  }

  yield* waitFor(runtime, lease, [`http-get://127.0.0.1:${lease.ports.dev.zero}/keepalive`]);
  yield* registerAliases(runtime, lease);
});

export const stackIsPrepared = Effect.fn("devStack.stackIsPrepared")(
  (runtime: StackRuntime, lease: StackLease) =>
    (lease.preparationIncomplete
      ? Effect.succeed("")
      : readCompose(runtime, lease, ["ps", "--status", "running", "--services"])
    ).pipe(
      Effect.map((output) => {
        const runningServices = new Set(output.split("\n").filter(Boolean));
        return ["meilisearch", "postgres", "redis", "toxiproxy", "zero-cache"].every((service) =>
          runningServices.has(service),
        );
      }),
    ),
);

const publishedServicePorts = (lease: StackLease) => ({
  toxiproxy: [
    lease.ports.dev.postgres,
    lease.ports.dev.redis,
    lease.ports.dev.meilisearch,
    lease.ports.dev.toxiproxy,
  ],
  "zero-cache": [lease.ports.dev.zero],
});

const validateReusedPorts = Effect.fn("devStack.validateReusedPorts")(function* (
  runtime: StackRuntime,
  lease: StackLease,
) {
  const output = yield* readCompose(runtime, lease, ["ps", "--status", "running", "--services"]);
  const running = new Set(output.split("\n").filter(Boolean));
  const expected = Object.entries(publishedServicePorts(lease))
    .filter(([service]) => !running.has(service))
    .flatMap(([, ports]) => ports);
  if (expected.length === 0) return;

  yield* validatePorts(expected).pipe(
    Effect.mapError(
      (error) =>
        new StackConfigurationError({
          message: `Cannot reuse stack ${lease.slug}: ${error.message}`,
        }),
    ),
  );
});

const bestEffortCleanup = Effect.fn("devStack.bestEffortCleanup")(function* (
  runtime: StackRuntime,
  lease: StackLease,
) {
  yield* unregisterAliases(runtime, lease);
  yield* compose(runtime, lease, [
    "down",
    "--volumes",
    "--remove-orphans",
    "--timeout",
    "120",
  ]).pipe(
    Effect.mapError(
      (error) =>
        new StackConfigurationError({
          message: `Stack teardown failed; lease ${lease.slug} retained for retry: ${error.message}`,
        }),
    ),
  );
  yield* releaseStack(runtime.stateDirectory, lease.worktreePath);
});

export const downStackResources = Effect.fn("devStack.downStackResources")(function* (
  runtime: StackRuntime,
  lease: StackLease,
) {
  yield* unregisterAliases(runtime, lease);
  yield* Effect.all(
    [
      compose(runtime, lease, ["down", "--volumes", "--remove-orphans", "--timeout", "120"]),
      compose(runtime, lease, ["down", "--volumes", "--remove-orphans", "--timeout", "120"], true),
    ],
    { concurrency: 1, discard: true, mode: "validate" },
  ).pipe(
    Effect.mapError(([devError, e2eError]) =>
      Option.orElse(devError, () => e2eError).pipe(
        Option.getOrElse(
          () =>
            new StackCommandError({
              command: "docker compose down",
              exitCode: -1,
              message: "Compose teardown failed",
            }),
        ),
      ),
    ),
  );
});

export const destroyStackResources = Effect.fn("devStack.destroyStackResources")(function* (
  runtime: StackRuntime,
  lease: StackLease,
) {
  yield* downStackResources(runtime, lease);
  yield* releaseStack(runtime.stateDirectory, lease.worktreePath);
});

export const upStack = Effect.fn("devStack.upStack")(function* (
  runtime: StackRuntime,
  options: ProvisionOptions = {},
) {
  const source = yield* currentStackSource(runtime);
  const preparationToken = `preparing-${runtime.pid}-${yield* Clock.currentTimeMillis}`;

  const result = yield* leaseStack({
    ownerPid: runtime.pid,
    preparationToken,
    source,
    stateDirectory: runtime.stateDirectory,
    worktreePath: runtime.cwd,
  });
  const validateSource =
    !(result.created || options.recreate) &&
    result.lease.source &&
    result.lease.source.databaseHash !== source.databaseHash
      ? new StackConfigurationError({
          message: "Database schema inputs changed. Run pnpm stack sync or pnpm stack reset.",
        })
      : Effect.void;
  const provision = validateSource.pipe(
    Effect.zipRight(result.created ? Effect.void : validateReusedPorts(runtime, result.lease)),
    Effect.zipRight(provisionStack(runtime, result.lease, options)),
    Effect.zipRight(
      completeStackPreparation({
        ownershipToken: preparationToken,
        source,
        stateDirectory: runtime.stateDirectory,
        worktreePath: runtime.cwd,
      }),
    ),
    Effect.map((lease) => ({
      created: result.created,
      lease: { ...lease, lifecycle: undefined },
    })),
  );

  return yield* provision.pipe(
    Effect.onExit((exit) =>
      result.created && Exit.isFailure(exit)
        ? bestEffortCleanup(runtime, result.lease).pipe(Effect.orDie)
        : clearStackLifecycle({
            ownershipToken: preparationToken,
            stateDirectory: runtime.stateDirectory,
            worktreePath: runtime.cwd,
          }).pipe(Effect.orDie),
    ),
  );
});
