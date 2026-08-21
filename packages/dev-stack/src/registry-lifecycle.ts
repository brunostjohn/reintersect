import { Effect, Option } from "effect";
import { ownershipTokenPid } from "#ownership";
import { processIsAlive } from "#process";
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
      if (registry.maintenance) {
        return yield* new StackConfigurationError({
          message: `Dev-stack maintenance is active in process ${registry.maintenance.ownerPid}`,
        });
      }
      const lease = registry.leases.find((candidate) => candidate.worktreePath === worktreePath);
      if (!lease) {
        return yield* new StackConfigurationError({
          message: "No stack is allocated for this worktree",
        });
      }
      if (lease.lifecycle) {
        const abandonedForegroundPid =
          lease.lifecycle._tag === "Foreground" ? lease.lifecycle.pid : undefined;
        const abandonedPreparingPid =
          lease.lifecycle._tag === "Preparing" ? lease.lifecycle.ownerPid : undefined;
        const abandonedPid = abandonedForegroundPid ?? abandonedPreparingPid;
        const abandoned = abandonedPid !== undefined && !(yield* processIsAlive(abandonedPid));
        if (!abandoned) {
          return yield* new StackConfigurationError({
            message: `Stack already has an active ${lease.lifecycle._tag} lifecycle`,
          });
        }
      }

      const claimed = { ...lease, lifecycle };
      yield* writeRegistry({
        stateDirectory,
        registry: {
          ...registry,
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
          ...registry,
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
  readonly maintenanceToken?: string;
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
          ...registry,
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
  maintenanceToken,
  ownershipToken,
  stateDirectory,
  worktreePath,
}: OwnedStackLifecycleOptions) {
  return yield* withRegistryLock(
    stateDirectory,
    Effect.gen(function* () {
      const registry = yield* readRegistry(stateDirectory);
      if (registry.maintenance && registry.maintenance.ownershipToken !== maintenanceToken) {
        return yield* new StackConfigurationError({
          message: `Dev-stack maintenance is active in process ${registry.maintenance.ownerPid}`,
        });
      }
      const lease = registry.leases.find((candidate) => candidate.worktreePath === worktreePath);
      if (!lease) return undefined;
      if (lease.lifecycle?._tag === "Stopping") {
        const stopperPid = ownershipTokenPid(lease.lifecycle.ownershipToken);
        const stopperAlive = Option.isSome(stopperPid)
          ? yield* processIsAlive(stopperPid.value)
          : true;
        if (stopperAlive) {
          return yield* new StackConfigurationError({
            message: "Stack teardown is already active",
          });
        }
      }
      if (
        lease.lifecycle?._tag === "Preparing" &&
        (yield* processIsAlive(lease.lifecycle.ownerPid))
      ) {
        return yield* new StackConfigurationError({
          message: `Stack provisioning is active in process ${lease.lifecycle.ownerPid}`,
        });
      }

      const previous =
        lease.lifecycle?._tag === "Stopping" ? lease.lifecycle.previous : lease.lifecycle;
      const stopping = {
        ...lease,
        lifecycle: {
          _tag: "Stopping" as const,
          ownershipToken,
          previous,
        },
      };
      yield* writeRegistry({
        stateDirectory,
        registry: {
          ...registry,
          version: STACK_REGISTRY_VERSION,
          leases: registry.leases.map((candidate) =>
            candidate.worktreePath === worktreePath ? stopping : candidate,
          ),
        },
      });
      return { ...lease, lifecycle: previous };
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
          ...registry,
          version: STACK_REGISTRY_VERSION,
          leases: registry.leases.map((candidate) =>
            candidate.worktreePath === worktreePath ? { ...candidate, lifecycle } : candidate,
          ),
        },
      });
    }),
  );
});
