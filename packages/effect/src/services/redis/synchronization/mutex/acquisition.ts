import type {
  RedisSynchronizationFailure,
  RedisSynchronizationMailbox,
} from "#services/redis/synchronization/types";
import type { MutexEvent, MutexTransitionOptions, MutexTransitionResult } from "./protocol";
import { createId } from "@paralleldrive/cuid2";
import { Duration, Effect, Option, Random } from "effect";
import { MutexLockAlreadyHeldError } from "#errors/redisSynchronization";
import { withLinkedRootSpan } from "#utils/traceContext";

/**
 * Waiters all compute the same lease deadline from the same server clock, so a crashed owner would
 * otherwise wake every contender on the same millisecond. A release is announced through the
 * mailbox instead and stays unjittered, because that path is already serialized by the script.
 */
export const MUTEX_LEASE_EXPIRY_JITTER = Duration.millis(250);

interface RedisMutexAcquisitionOptions {
  readonly id: string;
  readonly mailbox: RedisSynchronizationMailbox<MutexEvent>;
  readonly transition: (
    options: MutexTransitionOptions,
  ) => Effect.Effect<MutexTransitionResult, RedisSynchronizationFailure>;
}

export const makeRedisMutexAcquisition = ({
  id,
  mailbox,
  transition,
}: RedisMutexAcquisitionOptions) => {
  const acquire = Effect.gen(function* () {
    const acquisitionId = createId();
    const result = yield* transition({ action: "acquire", acquisitionId });

    if (!result.accepted) {
      return yield* new MutexLockAlreadyHeldError({
        id,
        message: "The mutex lock is already held.",
      });
    }

    return acquisitionId;
  }).pipe(Effect.uninterruptible);

  const waitForAnotherAttempt = Effect.fn("RedisMutex.waitForAnotherAttempt")(function* (
    operationId: string,
    leaseUntil: number,
    serverNow: number,
  ) {
    const changed = Effect.scoped(
      Effect.gen(function* () {
        const reader = yield* mailbox.attach;

        yield* reader.take.pipe(
          Effect.repeat({ until: (event) => event.operationId === operationId }),
          Effect.asVoid,
          Effect.catchTag("NoSuchElementException", () => Effect.void),
        );

        yield* reader.take.pipe(
          Effect.asVoid,
          Effect.catchTag("NoSuchElementException", () => Effect.void),
        );
      }),
    );
    const expired = Effect.sleep(Duration.millis(Math.max(1, leaseUntil - serverNow))).pipe(
      Effect.andThen(Random.nextIntBetween(0, Duration.toMillis(MUTEX_LEASE_EXPIRY_JITTER))),
      Effect.flatMap((jitter) => Effect.sleep(Duration.millis(jitter))),
    );

    yield* Effect.raceFirst(changed, expired);
  });

  const acquireWhenAvailable = Effect.gen(function* () {
    const acquisitionId = createId();
    const result = yield* transition({ action: "acquire", acquisitionId });

    if (result.accepted) {
      return Option.some(acquisitionId);
    }

    if (result.state.status === "locked") {
      yield* waitForAnotherAttempt(result.operationId, result.state.leaseUntil, result.now).pipe(
        Effect.interruptible,
      );
    }

    return Option.none<string>();
  }).pipe(
    withLinkedRootSpan("RedisMutex.acquireAttempt"),
    Effect.repeat({ until: Option.isSome }),
    Effect.map(Option.getOrThrow),
    Effect.uninterruptible,
  );

  const makeUnsafe = <E>(acquisition: Effect.Effect<string, E>) =>
    Effect.uninterruptibleMask((restore) =>
      Effect.gen(function* () {
        const acquisitionId = yield* acquisition;

        yield* restore(Effect.void).pipe(
          Effect.onInterrupt(() =>
            transition({ action: "release", acquisitionId }).pipe(
              Effect.catchAll(() => Effect.void),
              Effect.asVoid,
            ),
          ),
        );
      }),
    );

  return {
    acquire,
    acquireWhenAvailable,
    unsafeAcquire: makeUnsafe(acquire),
    unsafeAcquireWhenAvailable: makeUnsafe(acquireWhenAvailable),
  };
};
