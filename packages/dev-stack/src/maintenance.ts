import { Clock, Effect } from "effect";
import { processIsAlive } from "#process";
import { withRegistryLock } from "#registry-lock";
import { readRegistry, writeRegistry } from "#registry-storage";
import {
  STACK_REGISTRY_VERSION,
  StackConfigurationError,
  type StackMaintenance,
  type StackRuntime,
} from "#types";

export const assertMaintenanceAvailable = Effect.fn("devStack.assertMaintenanceAvailable")(
  (runtime: StackRuntime) =>
    readRegistry(runtime.stateDirectory).pipe(
      Effect.flatMap((registry) =>
        registry.maintenance
          ? new StackConfigurationError({
              message: `Dev-stack maintenance is active in process ${registry.maintenance.ownerPid}`,
            })
          : Effect.void,
      ),
    ),
);

export const claimMaintenance = Effect.fn("devStack.claimMaintenance")(function* (
  runtime: StackRuntime,
) {
  const startedAt = yield* Clock.currentTimeMillis;
  const ownershipToken = `maintenance-${runtime.pid}-${startedAt}`;

  return yield* withRegistryLock(
    runtime.stateDirectory,
    Effect.gen(function* () {
      const registry = yield* readRegistry(runtime.stateDirectory);
      if (registry.maintenance && (yield* processIsAlive(registry.maintenance.ownerPid))) {
        return yield* new StackConfigurationError({
          message: `Dev-stack maintenance is already active in process ${registry.maintenance.ownerPid}`,
        });
      }

      const maintenance = { ownerPid: runtime.pid, ownershipToken, startedAt };
      yield* writeRegistry({
        stateDirectory: runtime.stateDirectory,
        registry: { ...registry, maintenance, version: STACK_REGISTRY_VERSION },
      });
      return maintenance;
    }),
  );
});

interface ReleaseMaintenanceOptions {
  readonly maintenance: StackMaintenance;
  readonly runtime: StackRuntime;
}

export const releaseMaintenance = Effect.fn("devStack.releaseMaintenance")(function* ({
  maintenance,
  runtime,
}: ReleaseMaintenanceOptions) {
  yield* withRegistryLock(
    runtime.stateDirectory,
    Effect.gen(function* () {
      const registry = yield* readRegistry(runtime.stateDirectory);
      if (registry.maintenance?.ownershipToken !== maintenance.ownershipToken) return;

      yield* writeRegistry({
        stateDirectory: runtime.stateDirectory,
        registry: { ...registry, maintenance: undefined, version: STACK_REGISTRY_VERSION },
      });
    }),
  );
});
