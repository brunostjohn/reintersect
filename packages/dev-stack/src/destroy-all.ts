import { FileSystem } from "@effect/platform";
import { Effect, Either } from "effect";
import { printValue } from "#display";
import { runGarbageCollection } from "#gc";
import { claimMaintenance, releaseMaintenance } from "#maintenance";
import { destroyLease } from "#operations";
import { listStackLeases } from "#registry";
import { withRegistryLock } from "#registry-lock";
import { readRegistry } from "#registry-storage";
import { stopStack } from "#stop-supervisor";
import { StackConfigurationError, type StackLease, type StackRuntime } from "#types";

const destroyRegisteredLease = Effect.fn("devStack.destroyRegisteredLease")(function* (
  runtime: StackRuntime,
  lease: StackLease,
) {
  const fileSystem = yield* FileSystem.FileSystem;

  const worktreeExists = yield* fileSystem.exists(lease.worktreePath);
  if (worktreeExists) {
    return yield* stopStack({ ...runtime, cwd: lease.worktreePath });
  }
  return yield* destroyLease(runtime, lease);
});

const purgeStateDirectory = Effect.fn("devStack.purgeStateDirectory")(function* (
  runtime: StackRuntime,
) {
  const fileSystem = yield* FileSystem.FileSystem;

  yield* withRegistryLock(
    runtime.stateDirectory,
    Effect.gen(function* () {
      const registry = yield* readRegistry(runtime.stateDirectory);
      if (registry.leases.length > 0) {
        return yield* new StackConfigurationError({
          message: "A stack was created during global destroy; rerun after it finishes",
        });
      }

      const entries = yield* fileSystem.readDirectory(runtime.stateDirectory);
      yield* Effect.forEach(
        entries.filter((entry) => entry !== "registry.json" && entry !== "registry.lock"),
        (entry) =>
          fileSystem.remove(`${runtime.stateDirectory}/${entry}`, {
            force: true,
            recursive: true,
          }),
        { discard: true },
      );
    }),
  );
});

interface DestroyAllOptions {
  readonly apply: boolean;
  readonly json: boolean;
}

export const destroyAllStacks = Effect.fn("devStack.destroyAllStacks")(function* (
  runtime: StackRuntime,
  options: DestroyAllOptions,
) {
  const leases = yield* listStackLeases(runtime.stateDirectory);
  if (!options.apply) {
    const preview = {
      applied: false,
      stacks: leases.map((lease) => ({ slug: lease.slug, worktreePath: lease.worktreePath })),
      warning:
        "Applying this command destroys every dev and E2E volume, including unseeded integration/OAuth connections and tokens.",
    };
    return yield* printValue(
      options.json
        ? preview
        : [
            preview.warning,
            ...preview.stacks.map((stack) => `  ${stack.slug} ${stack.worktreePath}`),
            "Run pnpm stack destroy --all --apply to continue.",
          ].join("\n"),
      options.json,
    );
  }

  return yield* Effect.acquireUseRelease(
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
        const ownedLeases = yield* listStackLeases(runtime.stateDirectory);
        const results = yield* Effect.forEach(ownedLeases, (lease) =>
          destroyRegisteredLease(ownedRuntime, lease).pipe(
            Effect.either,
            Effect.map((result) => ({ lease, result })),
          ),
        );
        const failures = results.flatMap(({ lease, result }) =>
          Either.isLeft(result) ? [{ message: result.left.message, target: lease.slug }] : [],
        );
        if (failures.length > 0) {
          yield* printValue({ applied: true, failures }, options.json);
          return yield* new StackConfigurationError({
            message: `Global destroy failed for: ${failures.map((failure) => failure.target).join(", ")}`,
          });
        }

        yield* runGarbageCollection(ownedRuntime, {
          apply: true,
          json: options.json,
          quiet: true,
        });
        yield* purgeStateDirectory(ownedRuntime);
        yield* printValue(
          options.json
            ? { applied: true, destroyed: ownedLeases.map((lease) => lease.slug), failures: [] }
            : `Destroyed ${ownedLeases.length} registered stacks and reset dev-stack state`,
          options.json,
        );
      });
    },
    (maintenance) => releaseMaintenance({ maintenance, runtime }).pipe(Effect.orDie),
  );
});
