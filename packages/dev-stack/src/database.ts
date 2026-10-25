import { Effect } from "effect";
import { compose, requireLease, waitFor } from "#compose";
import { printLease, printValue } from "#display";
import { createPrismaEnvironment } from "#environment";
import { claimMaintenance, releaseMaintenance } from "#maintenance";
import { processIsAlive, runCommand } from "#process";
import { updateStackSource } from "#registry";
import { currentStackSource } from "#source";
import { startStack } from "#start-supervisor";
import { stopStack } from "#stop-supervisor";
import { StackConfigurationError, type StackRuntime } from "#types";

interface SyncDatabaseOptions {
  readonly dryRun: boolean;
  readonly json: boolean;
}

export const syncDatabase = Effect.fn("devStack.syncDatabase")(function* (
  runtime: StackRuntime,
  options: SyncDatabaseOptions,
) {
  const lease = yield* requireLease(runtime);
  if (options.dryRun) {
    return yield* printValue(
      options.json
        ? {
            dryRun: true,
            slug: lease.slug,
            warning: "Database synchronization may alter or drop unseeded local data.",
          }
        : [
            `Database synchronization preview for ${lease.slug}`,
            "This stops the watcher and Zero, generates Prisma clients, and applies db push.",
            "It preserves the volume and does not reseed, but schema changes may alter or drop unseeded data.",
            "Run pnpm stack sync to continue.",
          ].join("\n"),
      options.json,
    );
  }
  const profiles = yield* Effect.acquireUseRelease(
    claimMaintenance(runtime),
    (maintenance) => {
      const ownedRuntime = {
        ...runtime,
        environment: {
          ...runtime.environment,
          REINTERSECT_STACK_MAINTENANCE_TOKEN: maintenance.ownershipToken,
        },
      };
      return Effect.gen(function* () {
        const currentLease = yield* requireLease(ownedRuntime);
        const lifecycle =
          currentLease.lifecycle?._tag === "Stopping"
            ? currentLease.lifecycle.previous
            : currentLease.lifecycle;
        if (
          currentLease.e2eLifecycle &&
          (yield* processIsAlive(currentLease.e2eLifecycle.ownerPid))
        ) {
          return yield* new StackConfigurationError({
            message: `Cannot sync the database while E2E process ${currentLease.e2eLifecycle.ownerPid} is active`,
          });
        }

        const environment = createPrismaEnvironment(currentLease, ownedRuntime.environment);
        yield* stopStack(ownedRuntime, { retainLease: true, retainResources: true });
        yield* compose(ownedRuntime, currentLease, ["stop", "zero-cache"]);
        yield* compose(ownedRuntime, currentLease, [
          "up",
          "-d",
          "redis",
          "postgres",
          "meilisearch",
          "toxiproxy",
          "toxiproxy-init",
        ]);
        yield* waitFor(ownedRuntime, currentLease, [
          `tcp:127.0.0.1:${currentLease.ports.dev.postgres}`,
          `tcp:127.0.0.1:${currentLease.ports.dev.redis}`,
          `tcp:127.0.0.1:${currentLease.ports.dev.meilisearch}`,
        ]);
        yield* runCommand({
          command: "pnpm",
          args: ["exec", "turbo", "run", "db:generate", "--filter", "@reintersect/database"],
          cwd: ownedRuntime.cwd,
          environment,
        });
        yield* runCommand({
          command: "pnpm",
          args: ["--filter", "@reintersect/database", "db:extensions"],
          cwd: ownedRuntime.cwd,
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
          cwd: ownedRuntime.cwd,
          environment,
        });
        yield* runCommand({
          command: "pnpm",
          args: ["--filter", "@reintersect/database", "db:objects:apply"],
          cwd: ownedRuntime.cwd,
          environment,
        });
        yield* compose(ownedRuntime, currentLease, ["up", "-d", "--no-deps", "zero-cache"]);
        yield* waitFor(ownedRuntime, currentLease, [
          `http-get://127.0.0.1:${currentLease.ports.dev.zero}/keepalive`,
        ]);
        yield* updateStackSource({
          source: yield* currentStackSource(ownedRuntime),
          stateDirectory: ownedRuntime.stateDirectory,
          worktreePath: ownedRuntime.cwd,
        });
        return lifecycle?.profiles ?? [];
      });
    },
    (maintenance) => releaseMaintenance({ maintenance, runtime }).pipe(Effect.orDie),
  );
  const running = yield* startStack(runtime, profiles);
  return yield* printLease(running, options.json, true);
});
