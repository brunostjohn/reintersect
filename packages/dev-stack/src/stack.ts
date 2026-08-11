import type { StackLease, StackRuntime } from "#types";
import { Effect, Exit } from "effect";
import { compose, readCompose, registerAliases, unregisterAliases, waitFor } from "#compose";
import { createStackEnvironment } from "#environment";
import { runCommand } from "#process";
import { leaseStack, releaseStack } from "#registry";

const prepareData = Effect.fn("devStack.prepareData")(function* (
  runtime: StackRuntime,
  lease: StackLease,
) {
  const environment = createStackEnvironment(lease, runtime.environment);

  yield* runCommand({
    command: "pnpm",
    args: ["--filter", "@reintersect/database", "exec", "prisma", "generate"],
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
    args: ["--filter", "@reintersect/database", "exec", "prisma", "db", "seed"],
    cwd: runtime.cwd,
    environment,
  });
});

const provisionStack = Effect.fn("devStack.provisionStack")(function* (
  runtime: StackRuntime,
  lease: StackLease,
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
  yield* prepareData(runtime, lease);
  yield* compose(runtime, lease, ["up", "-d", "--no-deps", "zero-cache"]);
  yield* runCommand({
    command: "pnpm",
    args: ["--filter", "@reintersect/backend", "meili:setup"],
    cwd: runtime.cwd,
    environment: createStackEnvironment(lease, runtime.environment),
  });
  yield* waitFor(runtime, lease, [`http-get://127.0.0.1:${lease.ports.dev.zero}/keepalive`]);
  yield* registerAliases(runtime, lease);
});

export const stackIsPrepared = Effect.fn("devStack.stackIsPrepared")(
  (runtime: StackRuntime, lease: StackLease) =>
    readCompose(runtime, lease, ["ps", "--status", "running", "--services"]).pipe(
      Effect.map((output) => {
        const runningServices = new Set(output.split("\n").filter(Boolean));
        return ["meilisearch", "postgres", "redis", "toxiproxy", "zero-cache"].every((service) =>
          runningServices.has(service),
        );
      }),
    ),
);

const bestEffortCleanup = Effect.fn("devStack.bestEffortCleanup")(function* (
  runtime: StackRuntime,
  lease: StackLease,
) {
  yield* Effect.all(
    [
      unregisterAliases(runtime, lease),
      compose(runtime, lease, ["down", "--volumes", "--remove-orphans", "--timeout", "120"]),
      releaseStack(runtime.stateDirectory, lease.worktreePath),
    ],
    { concurrency: 1, discard: true, mode: "validate" },
  );
});

export const downStackResources = Effect.fn("devStack.downStackResources")(function* (
  runtime: StackRuntime,
  lease: StackLease,
) {
  yield* unregisterAliases(runtime, lease);
  yield* compose(runtime, lease, ["down", "--volumes", "--remove-orphans", "--timeout", "120"]);
});

export const destroyStackResources = Effect.fn("devStack.destroyStackResources")(function* (
  runtime: StackRuntime,
  lease: StackLease,
) {
  yield* downStackResources(runtime, lease);
  yield* releaseStack(runtime.stateDirectory, lease.worktreePath);
});

export const upStack = Effect.fn("devStack.upStack")((runtime: StackRuntime) =>
  Effect.acquireUseRelease(
    leaseStack({
      ownerPid: runtime.pid,
      stateDirectory: runtime.stateDirectory,
      worktreePath: runtime.cwd,
    }),
    (result) => provisionStack(runtime, result.lease).pipe(Effect.as(result)),
    (result, exit) =>
      result.created && Exit.isFailure(exit)
        ? bestEffortCleanup(runtime, result.lease).pipe(Effect.orDie)
        : Effect.void,
  ),
);
