import { Clock, Effect, Option } from "effect";
import { createStackLease, createStackPorts } from "#identity";
import { busyPorts, stackPortList } from "#ports";
import { withRegistryLock } from "#registry-lock";
import { readRegistry, writeRegistry } from "#registry-storage";
import {
  type LeaseResult,
  STACK_REGISTRY_VERSION,
  STACK_SLOT_COUNT,
  StackConfigurationError,
} from "#types";

export const findStackLease = Effect.fn("devStack.findStackLease")(
  (stateDirectory: string, worktreePath: string) =>
    readRegistry(stateDirectory).pipe(
      Effect.map((registry) =>
        registry.leases.find((lease) => lease.worktreePath === worktreePath),
      ),
    ),
);

export const listStackLeases = Effect.fn("devStack.listStackLeases")((stateDirectory: string) =>
  readRegistry(stateDirectory).pipe(Effect.map((registry) => registry.leases)),
);

interface LeaseStackOptions {
  readonly ownerPid: number;
  readonly stateDirectory: string;
  readonly worktreePath: string;
}

export const leaseStack = Effect.fn("devStack.leaseStack")(function* ({
  ownerPid,
  stateDirectory,
  worktreePath,
}: LeaseStackOptions) {
  return yield* withRegistryLock(
    stateDirectory,
    Effect.gen(function* () {
      const registry = yield* readRegistry(stateDirectory);
      const existing = registry.leases.find(
        (candidateLease) => candidateLease.worktreePath === worktreePath,
      );
      if (existing) return { lease: existing, created: false } satisfies LeaseResult;

      const occupiedSlots = new Set(registry.leases.map((candidateLease) => candidateLease.slot));
      const freeSlots = Array.from({ length: STACK_SLOT_COUNT }, (_, index) => index).filter(
        (candidate) => !occupiedSlots.has(candidate),
      );
      if (freeSlots.length === 0) {
        return yield* new StackConfigurationError({
          message: `All ${STACK_SLOT_COUNT} development stack slots are in use`,
        });
      }

      const slotPorts = (candidate: number) => stackPortList(createStackPorts(candidate));
      const slot = yield* Effect.findFirst(freeSlots, (candidate) =>
        busyPorts(slotPorts(candidate)).pipe(Effect.map((busy) => busy.length === 0)),
      );
      if (Option.isNone(slot)) {
        const blocked = yield* Effect.forEach(freeSlots, (candidate) =>
          busyPorts(slotPorts(candidate)).pipe(
            Effect.map((busy) => `slot ${candidate} blocked by ports ${busy.join(", ")}`),
          ),
        );
        return yield* new StackConfigurationError({
          message: `No stack slot with free ports: ${blocked.join("; ")}`,
        });
      }

      const createdAt = yield* Clock.currentTimeMillis;
      const lease = createStackLease({ createdAt, ownerPid, slot: slot.value, worktreePath });
      if (registry.leases.some((candidate) => candidate.slug === lease.slug)) {
        return yield* new StackConfigurationError({
          message: `Stack slug collision for ${lease.slug}; move or rename the worktree`,
        });
      }
      yield* writeRegistry({
        stateDirectory,
        registry: {
          version: STACK_REGISTRY_VERSION,
          leases: [...registry.leases, lease],
        },
      });

      return { lease, created: true } satisfies LeaseResult;
    }),
  );
});

export const releaseStack = Effect.fn("devStack.releaseStack")(
  (stateDirectory: string, worktreePath: string) =>
    withRegistryLock(
      stateDirectory,
      Effect.gen(function* () {
        const registry = yield* readRegistry(stateDirectory);
        yield* writeRegistry({
          stateDirectory,
          registry: {
            version: STACK_REGISTRY_VERSION,
            leases: registry.leases.filter((lease) => lease.worktreePath !== worktreePath),
          },
        });
      }),
    ),
);
