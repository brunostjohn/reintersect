import type {
  RedisMutex,
  RedisMutexOptions,
  RedisSynchronizationAdapter,
} from "#services/redis/synchronization/types";
import { createId } from "@paralleldrive/cuid2";
import { Duration, Effect, Fiber, Option, Ref, Schema, type Scope } from "effect";
import { MutexLockNotOwnedError } from "#errors/redisSynchronization";
import { makeRedisMutexAcquisition } from "./acquisition";
import {
  MutexBreakOutcomeSchema,
  MutexEventSchema,
  type MutexLease,
  type MutexTransitionOptions,
  MutexTransitionResultSchema,
} from "./protocol";
import { type ActiveRedisMutexLease, registerRedisMutexScopedLease } from "./scopedLease";
import { MUTEX_TRANSITION_SCRIPT } from "./script";

export const MUTEX_LEASE_DURATION = Duration.seconds(60);
export const SYNCHRONIZATION_RETENTION_DURATION = Duration.seconds(5);

const mailboxIdForMutex = (id: string) => `redis-sync:mutex:${id}`;

const notOwned = (id: string) =>
  new MutexLockNotOwnedError({
    id,
    message: "The mutex is not locked by this handle.",
  });

interface ActiveLeaseTransitionOptions {
  readonly action: "pass" | "release";
  readonly lease: ActiveRedisMutexLease;
  readonly nextUnlockId?: string;
}

interface MakeRedisMutexOptions extends RedisMutexOptions {
  readonly adapter: RedisSynchronizationAdapter;
  readonly id?: string;
}

export const makeRedisMutex = ({
  adapter,
  id = createId(),
  unlockId = createId(),
}: MakeRedisMutexOptions): RedisMutex => {
  const mailboxId = mailboxIdForMutex(id);
  const mailbox = adapter.mailbox({ id: mailboxId, message: MutexEventSchema });
  const activeLease = Ref.unsafeMake<Option.Option<ActiveRedisMutexLease>>(Option.none());

  const transition = Effect.fn("RedisMutex.transition")(function* ({
    action,
    acquisitionId = "",
    nextUnlockId = "",
    heldLease,
  }: MutexTransitionOptions) {
    const result = yield* adapter.atomicTransition({
      arguments: [
        action,
        createId(),
        heldLease?.unlockId ?? unlockId,
        heldLease?.acquisitionId ?? acquisitionId,
        nextUnlockId,
        String(Duration.toMillis(MUTEX_LEASE_DURATION)),
        String(Duration.toMillis(SYNCHRONIZATION_RETENTION_DURATION)),
        String(heldLease?.leaseUntil ?? ""),
      ],
      mailboxId,
      script: MUTEX_TRANSITION_SCRIPT,
    });

    return yield* Schema.decodeUnknown(Schema.parseJson(MutexTransitionResultSchema))(result);
  });

  const acquisition = makeRedisMutexAcquisition({
    id,
    mailbox,
    transition,
  });

  const renewLease = Effect.fn("RedisMutex.renewLease")(function* (acquisitionId: string) {
    const result = yield* transition({ action: "renew", acquisitionId });

    if (!result.accepted) {
      return yield* notOwned(id);
    }
  });

  const adoptOwnership = Effect.gen(function* () {
    const result = yield* transition({ action: "renew" });

    if (!result.accepted || result.state.status !== "locked") {
      return yield* notOwned(id);
    }

    return result.state.acquisitionId;
  });

  const transitionActiveLease = Effect.fn("RedisMutex.transitionActiveLease")(function* ({
    action,
    lease,
    nextUnlockId = "",
  }: ActiveLeaseTransitionOptions) {
    return yield* lease.gate.withPermits(1)(
      Effect.gen(function* () {
        const result = yield* transition({
          action,
          acquisitionId: lease.acquisitionId,
          nextUnlockId,
        });

        if (result.accepted) {
          yield* Ref.set(lease.passed, true);
          yield* Fiber.interrupt(lease.renewal);
          yield* Ref.update(activeLease, (active) =>
            Option.filter(active, (current) => current.acquisitionId !== lease.acquisitionId),
          );
        }

        return result;
      }),
    );
  });

  const intentionalTransition = Effect.fn("RedisMutex.intentionalTransition")(function* (
    action: "pass" | "release",
    nextUnlockId = "",
  ) {
    const active = yield* Ref.get(activeLease);

    return yield* Option.match(active, {
      onNone: () => transition({ action, nextUnlockId }),
      onSome: (lease) => transitionActiveLease({ action, lease, nextUnlockId }),
    });
  });

  const unlock = Effect.gen(function* () {
    const result = yield* intentionalTransition("release");

    if (!result.accepted) {
      return yield* notOwned(id);
    }
  });

  /**
   * A manual renewal takes the same gate as unlock and pass so it cannot interleave with the
   * background renewal fiber or an in-flight release, and it renews the acquisition this handle
   * actually holds rather than any acquisition that happens to share its unlock id. An unsafe
   * acquisition has no tracked lease, so there it can only match on the unlock id.
   */
  const renew = Effect.gen(function* () {
    const active = yield* Ref.get(activeLease);

    return yield* Option.match(active, {
      onNone: () => renewLease(""),
      onSome: (lease) => lease.gate.withPermits(1)(renewLease(lease.acquisitionId)),
    });
  });

  const acquireScoped = <E>(acquisitionEffect: Effect.Effect<string, E>) =>
    Effect.withFiberRuntime<void, E, Scope.Scope>((ownerFiber) =>
      Effect.gen(function* () {
        const acquisitionId = yield* acquisitionEffect;

        yield* registerRedisMutexScopedLease({
          acquisitionId,
          activeLease,
          id,
          ownerFiber,
          release: transition({ action: "release", acquisitionId }).pipe(Effect.asVoid),
          renew: renewLease(acquisitionId),
        });
      }).pipe(Effect.uninterruptible),
    );

  const passLock = Effect.fn("RedisMutex.passLock")(function* (nextUnlockId: string) {
    const result = yield* intentionalTransition("pass", nextUnlockId);

    if (!result.accepted) {
      return yield* notOwned(id);
    }
  });

  const isLocked = transition({ action: "probe" }).pipe(
    Effect.map((result) => result.state.status === "locked"),
  );

  const currentLease = transition({ action: "probe" }).pipe(
    Effect.map(({ state }) =>
      state.status === "locked"
        ? Option.some<MutexLease>({
            acquisitionId: state.acquisitionId,
            leaseUntil: state.leaseUntil,
            unlockId: state.unlockId,
          })
        : Option.none<MutexLease>(),
    ),
  );

  const forceRelease = transition({ action: "break" }).pipe(Effect.asVoid);

  const breakIfHeldBy = Effect.fn("RedisMutex.breakIfHeldBy")((heldLease: MutexLease) =>
    transition({ action: "break-held", heldLease }).pipe(
      Effect.flatMap(({ reason }) => Schema.decodeUnknown(MutexBreakOutcomeSchema)(reason)),
    ),
  );

  return {
    id,
    unlockId,
    lock: acquireScoped(acquisition.acquire),
    awaitLock: acquireScoped(acquisition.acquireWhenAvailable),
    adopt: acquireScoped(adoptOwnership),
    unsafeLock: acquisition.unsafeAcquire,
    unsafeAwaitLock: acquisition.unsafeAcquireWhenAvailable,
    isLocked,
    lease: currentLease,
    renew,
    unlock,
    forceRelease,
    breakIfHeldBy,
    passLock,
  };
};
