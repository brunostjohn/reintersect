import { Effect } from "effect";
import { withRegistryLock } from "#registry-lock";
import { readRegistry, writeRegistry } from "#registry-storage";
import { STACK_REGISTRY_VERSION, StackConfigurationError, type StackLifecycle } from "#types";

interface StackLifecycleOptions {
  readonly lifecycle: StackLifecycle;
  readonly stateDirectory: string;
  readonly worktreePath: string;
}

export const claimStackLifecycle = Effect.fn("devStack.claimStackLifecycle")(function* ({
  lifecycle,
  stateDirectory,
  worktreePath,
}: StackLifecycleOptions) {
  return yield* withRegistryLock(
    stateDirectory,
    Effect.gen(function* () {
      const registry = yield* readRegistry(stateDirectory);
      const lease = registry.leases.find((candidate) => candidate.worktreePath === worktreePath);
      if (!lease) {
        return yield* new StackConfigurationError({
          message: "No stack is allocated for this worktree",
        });
      }
      if (lease.lifecycle) {
        return yield* new StackConfigurationError({
          message: `Stack already has an active ${lease.lifecycle._tag} lifecycle`,
        });
      }

      const claimed = { ...lease, lifecycle };
      yield* writeRegistry({
        stateDirectory,
        registry: {
          version: STACK_REGISTRY_VERSION,
          leases: registry.leases.map((candidate) =>
            candidate.worktreePath === worktreePath ? claimed : candidate,
          ),
        },
      });
      return claimed;
    }),
  );
});

interface ReplaceStackLifecycleOptions extends StackLifecycleOptions {
  readonly ownershipToken: string;
}

export const replaceStackLifecycle = Effect.fn("devStack.replaceStackLifecycle")(function* ({
  lifecycle,
  ownershipToken,
  stateDirectory,
  worktreePath,
}: ReplaceStackLifecycleOptions) {
  return yield* withRegistryLock(
    stateDirectory,
    Effect.gen(function* () {
      const registry = yield* readRegistry(stateDirectory);
      const lease = registry.leases.find((candidate) => candidate.worktreePath === worktreePath);
      if (!lease?.lifecycle || lease.lifecycle.ownershipToken !== ownershipToken) {
        return yield* new StackConfigurationError({ message: "Stack lifecycle ownership changed" });
      }

      const replaced = { ...lease, lifecycle };
      yield* writeRegistry({
        stateDirectory,
        registry: {
          version: STACK_REGISTRY_VERSION,
          leases: registry.leases.map((candidate) =>
            candidate.worktreePath === worktreePath ? replaced : candidate,
          ),
        },
      });
      return replaced;
    }),
  );
});

interface OwnedStackLifecycleOptions {
  readonly ownershipToken: string;
  readonly stateDirectory: string;
  readonly worktreePath: string;
}

export const clearStackLifecycle = Effect.fn("devStack.clearStackLifecycle")(function* ({
  ownershipToken,
  stateDirectory,
  worktreePath,
}: OwnedStackLifecycleOptions) {
  return yield* withRegistryLock(
    stateDirectory,
    Effect.gen(function* () {
      const registry = yield* readRegistry(stateDirectory);
      const lease = registry.leases.find((candidate) => candidate.worktreePath === worktreePath);
      if (!lease?.lifecycle || lease.lifecycle.ownershipToken !== ownershipToken) return;

      yield* writeRegistry({
        stateDirectory,
        registry: {
          version: STACK_REGISTRY_VERSION,
          leases: registry.leases.map((candidate) =>
            candidate.worktreePath === worktreePath
              ? { ...candidate, lifecycle: undefined }
              : candidate,
          ),
        },
      });
    }),
  );
});

export const claimStackTeardown = Effect.fn("devStack.claimStackTeardown")(function* ({
  ownershipToken,
  stateDirectory,
  worktreePath,
}: OwnedStackLifecycleOptions) {
  return yield* withRegistryLock(
    stateDirectory,
    Effect.gen(function* () {
      const registry = yield* readRegistry(stateDirectory);
      const lease = registry.leases.find((candidate) => candidate.worktreePath === worktreePath);
      if (!lease) return undefined;
      if (lease.lifecycle?._tag === "Stopping") {
        return yield* new StackConfigurationError({ message: "Stack teardown is already active" });
      }

      const stopping = {
        ...lease,
        lifecycle: {
          _tag: "Stopping" as const,
          ownershipToken,
          previous: lease.lifecycle,
        },
      };
      yield* writeRegistry({
        stateDirectory,
        registry: {
          version: STACK_REGISTRY_VERSION,
          leases: registry.leases.map((candidate) =>
            candidate.worktreePath === worktreePath ? stopping : candidate,
          ),
        },
      });
      return lease;
    }),
  );
});

interface RestoreStackLifecycleOptions extends OwnedStackLifecycleOptions {
  readonly lifecycle: StackLifecycle | undefined;
}

export const restoreStackLifecycle = Effect.fn("devStack.restoreStackLifecycle")(function* ({
  lifecycle,
  ownershipToken,
  stateDirectory,
  worktreePath,
}: RestoreStackLifecycleOptions) {
  return yield* withRegistryLock(
    stateDirectory,
    Effect.gen(function* () {
      const registry = yield* readRegistry(stateDirectory);
      const lease = registry.leases.find((candidate) => candidate.worktreePath === worktreePath);
      if (
        lease?.lifecycle?._tag !== "Stopping" ||
        lease.lifecycle.ownershipToken !== ownershipToken
      ) {
        return;
      }

      yield* writeRegistry({
        stateDirectory,
        registry: {
          version: STACK_REGISTRY_VERSION,
          leases: registry.leases.map((candidate) =>
            candidate.worktreePath === worktreePath ? { ...candidate, lifecycle } : candidate,
          ),
        },
      });
    }),
  );
});
