import { Clock, Effect, Option, Schema } from "effect";
import { createStackLease, createStackPorts, createStackUrls } from "#identity";
import { busyPorts, stackPortList } from "#ports";
import { processIsAlive } from "#process";
import { withRegistryLock } from "#registry-lock";
import { readRegistry, writeRegistry } from "#registry-storage";
import {
  type LeaseResult,
  STACK_REGISTRY_VERSION,
  STACK_SLOT_COUNT,
  StackConfigurationError,
  type StackLease,
  StackProfile,
  type StackSource,
} from "#types";

const validateSelectedLease = Effect.fn("devStack.validateSelectedLease")((lease: StackLease) => {
  const lifecycle =
    lease.lifecycle?._tag === "Stopping" ? lease.lifecycle.previous : lease.lifecycle;
  const unsupported = (lifecycle?.profiles ?? []).filter(
    (profile) => !Schema.is(StackProfile)(profile),
  );

  return unsupported.length === 0
    ? Effect.succeed(lease)
    : new StackConfigurationError({
        message: `Stack at ${lease.worktreePath} uses profiles unsupported by this checkout: ${unsupported.join(", ")}. Run this command from a checkout that supports those profiles; use that checkout to stop or change the stack before retrying here.`,
      });
});

export const findStackLease = Effect.fn("devStack.findStackLease")(
  (stateDirectory: string, worktreePath: string) =>
    readRegistry(stateDirectory).pipe(
      Effect.map((registry) =>
        registry.leases.find((lease) => lease.worktreePath === worktreePath),
      ),
      Effect.flatMap((lease) =>
        lease === undefined ? Effect.succeed(lease) : validateSelectedLease(lease),
      ),
    ),
);

export const listStackLeases = Effect.fn("devStack.listStackLeases")((stateDirectory: string) =>
  readRegistry(stateDirectory).pipe(Effect.map((registry) => registry.leases)),
);

interface LeaseStackOptions {
  readonly ownerPid: number;
  readonly preparationToken?: string;
  readonly source?: StackSource;
  readonly stateDirectory: string;
  readonly worktreePath: string;
}

export const leaseStack = Effect.fn("devStack.leaseStack")(function* ({
  ownerPid,
  preparationToken,
  source,
  stateDirectory,
  worktreePath,
}: LeaseStackOptions) {
  return yield* withRegistryLock(
    stateDirectory,
    Effect.gen(function* () {
      const registry = yield* readRegistry(stateDirectory);
      if (registry.maintenance) {
        return yield* new StackConfigurationError({
          message: `Dev-stack maintenance is active in process ${registry.maintenance.ownerPid}`,
        });
      }
      const existing = registry.leases.find(
        (candidateLease) => candidateLease.worktreePath === worktreePath,
      );
      if (existing) {
        yield* validateSelectedLease(existing);
        if (!preparationToken) return { lease: existing, created: false } satisfies LeaseResult;
        if (
          existing.lifecycle &&
          (existing.lifecycle._tag !== "Preparing" ||
            (yield* processIsAlive(existing.lifecycle.ownerPid)))
        ) {
          return yield* new StackConfigurationError({
            message: `Stack already has an active ${existing.lifecycle._tag} lifecycle`,
          });
        }
        const preparing = {
          ...existing,
          urls: createStackUrls(existing.slug),
          preparationIncomplete: true,
          dataInitialized: existing.dataInitialized ?? existing.preparationIncomplete === false,
          lifecycle: {
            _tag: "Preparing" as const,
            ownerPid,
            ownershipToken: preparationToken,
            profiles: [],
          },
        };
        yield* writeRegistry({
          stateDirectory,
          registry: {
            ...registry,
            version: STACK_REGISTRY_VERSION,
            leases: registry.leases.map((candidate) =>
              candidate.worktreePath === worktreePath ? preparing : candidate,
            ),
          },
        });
        return { lease: preparing, created: false } satisfies LeaseResult;
      }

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
      const allocated = createStackLease({
        createdAt,
        ownerPid,
        source,
        slot: slot.value,
        worktreePath,
      });
      const lease = preparationToken
        ? {
            ...allocated,
            preparationIncomplete: true,
            lifecycle: {
              _tag: "Preparing" as const,
              ownerPid,
              ownershipToken: preparationToken,
              profiles: [],
            },
          }
        : allocated;
      if (registry.leases.some((candidate) => candidate.slug === lease.slug)) {
        return yield* new StackConfigurationError({
          message: `Stack slug collision for ${lease.slug}; move or rename the worktree`,
        });
      }
      yield* writeRegistry({
        stateDirectory,
        registry: {
          ...registry,
          version: STACK_REGISTRY_VERSION,
          leases: [...registry.leases, lease],
        },
      });

      return { lease, created: true } satisfies LeaseResult;
    }),
  );
});

interface UpdateStackSourceOptions {
  readonly source: StackSource;
  readonly stateDirectory: string;
  readonly worktreePath: string;
}

export const updateStackSource = Effect.fn("devStack.updateStackSource")(function* ({
  source,
  stateDirectory,
  worktreePath,
}: UpdateStackSourceOptions) {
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

      const updated = { ...lease, source, urls: createStackUrls(lease.slug) };
      yield* writeRegistry({
        stateDirectory,
        registry: {
          ...registry,
          version: STACK_REGISTRY_VERSION,
          leases: registry.leases.map((candidate) =>
            candidate.worktreePath === worktreePath ? updated : candidate,
          ),
        },
      });
      return updated;
    }),
  );
});

interface CompleteStackPreparationOptions extends UpdateStackSourceOptions {
  readonly ownershipToken: string;
}

export const completeStackPreparation = Effect.fn("devStack.completeStackPreparation")(function* ({
  ownershipToken,
  source,
  stateDirectory,
  worktreePath,
}: CompleteStackPreparationOptions) {
  return yield* withRegistryLock(
    stateDirectory,
    Effect.gen(function* () {
      const registry = yield* readRegistry(stateDirectory);
      const lease = registry.leases.find((candidate) => candidate.worktreePath === worktreePath);
      if (
        lease?.lifecycle?._tag !== "Preparing" ||
        lease.lifecycle.ownershipToken !== ownershipToken
      ) {
        return yield* new StackConfigurationError({
          message: "Stack preparation ownership changed",
        });
      }

      const completed = { ...lease, preparationIncomplete: false, source };
      yield* writeRegistry({
        stateDirectory,
        registry: {
          ...registry,
          version: STACK_REGISTRY_VERSION,
          leases: registry.leases.map((candidate) =>
            candidate.worktreePath === worktreePath ? completed : candidate,
          ),
        },
      });
      return completed;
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
            ...registry,
            version: STACK_REGISTRY_VERSION,
            leases: registry.leases.filter((lease) => lease.worktreePath !== worktreePath),
          },
        });
      }),
    ),
);

export const releaseStackIfUnused = Effect.fn("devStack.releaseStackIfUnused")(
  (stateDirectory: string, worktreePath: string) =>
    withRegistryLock(
      stateDirectory,
      Effect.gen(function* () {
        const registry = yield* readRegistry(stateDirectory);
        const lease = registry.leases.find((candidate) => candidate.worktreePath === worktreePath);
        if (!lease || lease.lifecycle || lease.e2eLifecycle) return false;

        yield* writeRegistry({
          stateDirectory,
          registry: {
            ...registry,
            version: STACK_REGISTRY_VERSION,
            leases: registry.leases.filter((candidate) => candidate.worktreePath !== worktreePath),
          },
        });
        return true;
      }),
    ),
);
