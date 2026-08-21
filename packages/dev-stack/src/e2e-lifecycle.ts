import { Clock, Effect } from "effect";
import { ownershipToken } from "#ownership";
import { processIsAlive } from "#process";
import { withRegistryLock } from "#registry-lock";
import { readRegistry, writeRegistry } from "#registry-storage";
import {
  type E2eLifecycle,
  STACK_REGISTRY_VERSION,
  StackConfigurationError,
  type StackLease,
  type StackRuntime,
} from "#types";

const updateLease = (
  leases: ReadonlyArray<StackLease>,
  worktreePath: string,
  update: (lease: StackLease) => StackLease,
) => leases.map((lease) => (lease.worktreePath === worktreePath ? update(lease) : lease));

interface ClaimE2eLifecycleOptions {
  readonly lease: StackLease;
  readonly runtime: StackRuntime;
  readonly tokenPath: string;
}

export const claimE2eLifecycle = Effect.fn("devStack.claimE2eLifecycle")(function* ({
  lease,
  runtime,
  tokenPath,
}: ClaimE2eLifecycleOptions) {
  const token = yield* ownershipToken(runtime, lease);
  const startedAt = yield* Clock.currentTimeMillis;

  return yield* withRegistryLock(
    runtime.stateDirectory,
    Effect.gen(function* () {
      const registry = yield* readRegistry(runtime.stateDirectory);
      if (registry.maintenance) {
        return yield* new StackConfigurationError({
          message: `Dev-stack maintenance is active in process ${registry.maintenance.ownerPid}`,
        });
      }
      const current = registry.leases.find((candidate) => candidate.worktreePath === runtime.cwd);
      if (!current) {
        return yield* new StackConfigurationError({
          message: "No stack is allocated for this worktree",
        });
      }
      if (current.e2eLifecycle && (yield* processIsAlive(current.e2eLifecycle.ownerPid))) {
        return yield* new StackConfigurationError({
          message: `E2E is already running for ${current.slug} in process ${current.e2eLifecycle.ownerPid}`,
        });
      }

      const lifecycle = {
        cwd: runtime.cwd,
        ownerPid: runtime.pid,
        ownershipToken: token,
        startedAt,
        tokenPath,
      };
      yield* writeRegistry({
        stateDirectory: runtime.stateDirectory,
        registry: {
          ...registry,
          version: STACK_REGISTRY_VERSION,
          leases: updateLease(registry.leases, runtime.cwd, (candidate) => ({
            ...candidate,
            e2eLifecycle: lifecycle,
          })),
        },
      });
      return lifecycle;
    }),
  );
});

export const requireE2eLifecycle = Effect.fn("devStack.requireE2eLifecycle")(function* (
  runtime: StackRuntime,
  lease: StackLease,
) {
  const token = runtime.environment.REINTERSECT_STACK_E2E_OWNERSHIP_TOKEN;
  if (!token) {
    return yield* new StackConfigurationError({
      message: "E2E services require controller ownership",
    });
  }

  const registry = yield* readRegistry(runtime.stateDirectory);
  const current = registry.leases.find((candidate) => candidate.worktreePath === runtime.cwd);
  if (
    !current?.e2eLifecycle ||
    current.e2eLifecycle.ownershipToken !== token ||
    current.e2eLifecycle.ownerPid !== lease.e2eLifecycle?.ownerPid
  ) {
    return yield* new StackConfigurationError({ message: "E2E lifecycle ownership changed" });
  }
  return current.e2eLifecycle;
});

interface ReleaseE2eLifecycleOptions {
  readonly lifecycle: E2eLifecycle;
  readonly runtime: StackRuntime;
}

export const releaseE2eLifecycle = Effect.fn("devStack.releaseE2eLifecycle")(function* ({
  lifecycle,
  runtime,
}: ReleaseE2eLifecycleOptions) {
  yield* withRegistryLock(
    runtime.stateDirectory,
    Effect.gen(function* () {
      const registry = yield* readRegistry(runtime.stateDirectory);
      const current = registry.leases.find((candidate) => candidate.worktreePath === runtime.cwd);
      if (current?.e2eLifecycle?.ownershipToken !== lifecycle.ownershipToken) return;

      yield* writeRegistry({
        stateDirectory: runtime.stateDirectory,
        registry: {
          ...registry,
          version: STACK_REGISTRY_VERSION,
          leases: updateLease(registry.leases, runtime.cwd, (candidate) => ({
            ...candidate,
            e2eLifecycle: undefined,
          })),
        },
      });
    }),
  );
});
