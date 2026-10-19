import { Effect } from "effect";
import { withRegistryLock } from "#registry-lock";
import { readRegistry, writeRegistry } from "#registry-storage";
import { StackConfigurationError, type StackLease, type StackRuntime } from "#types";

interface SetStackDataInitializedOptions {
  readonly runtime: StackRuntime;
  readonly lease: StackLease;
  readonly initialized: boolean;
}

export const setStackDataInitialized = Effect.fn("devStack.setStackDataInitialized")(function* ({
  runtime,
  lease,
  initialized,
}: SetStackDataInitializedOptions) {
  return yield* withRegistryLock(
    runtime.stateDirectory,
    Effect.gen(function* () {
      const registry = yield* readRegistry(runtime.stateDirectory);
      const current = registry.leases.find((candidate) => candidate.worktreePath === runtime.cwd);
      if (
        lease.lifecycle?._tag !== "Preparing" ||
        current?.lifecycle?._tag !== "Preparing" ||
        current.lifecycle.ownershipToken !== lease.lifecycle.ownershipToken
      ) {
        return yield* new StackConfigurationError({
          message: "Stack data initialization ownership changed",
        });
      }

      yield* writeRegistry({
        stateDirectory: runtime.stateDirectory,
        registry: {
          ...registry,
          leases: registry.leases.map((candidate) =>
            candidate.worktreePath === runtime.cwd
              ? { ...candidate, dataInitialized: initialized }
              : candidate,
          ),
        },
      });
    }),
  );
});
