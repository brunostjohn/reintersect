import { Duration, Effect, Fiber, Option, Predicate, Ref, Schedule } from "effect";
import { withLinkedRootSpan } from "#utils/traceContext";

export const MUTEX_RENEW_INTERVAL = Duration.seconds(20);

const MUTEX_RENEW_RETRY_SCHEDULE = Schedule.exponential(Duration.seconds(1)).pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(4)),
);

export interface ActiveRedisMutexLease {
  readonly acquisitionId: string;
  readonly gate: Effect.Semaphore;
  readonly passed: Ref.Ref<boolean>;
  readonly renewal: Fiber.RuntimeFiber<void, never>;
}

interface RegisterScopedLeaseOptions {
  readonly acquisitionId: string;
  readonly activeLease: Ref.Ref<Option.Option<ActiveRedisMutexLease>>;
  readonly id: string;
  readonly ownerFiber: Fiber.RuntimeFiber<unknown, unknown>;
  readonly release: Effect.Effect<void, unknown>;
  readonly renew: Effect.Effect<void, unknown>;
}

export const registerRedisMutexScopedLease = Effect.fn("RedisMutex.registerScopedLease")(
  function* ({
    acquisitionId,
    activeLease,
    id,
    ownerFiber,
    release,
    renew,
  }: RegisterScopedLeaseOptions) {
    const passed = yield* Ref.make(false);
    const gate = yield* Effect.makeSemaphore(1);

    const renewal = yield* Effect.sleep(MUTEX_RENEW_INTERVAL).pipe(
      Effect.andThen(
        gate
          .withPermits(1)(renew.pipe(withLinkedRootSpan("RedisMutex.renewAttempt")))
          .pipe(
            Effect.retry({
              schedule: MUTEX_RENEW_RETRY_SCHEDULE,
              while: (error) => !Predicate.isTagged(error, "MutexLockNotOwnedError"),
            }),
          ),
      ),
      Effect.forever,
      Effect.catchAll(() =>
        Effect.logWarning("Redis mutex lease renewal failed; interrupting its owner.").pipe(
          Effect.annotateLogs({ mutexId: id }),
          Effect.andThen(Fiber.interruptFork(ownerFiber)),
        ),
      ),
      Effect.interruptible,
      Effect.forkScoped,
    );

    yield* Ref.set(activeLease, Option.some({ acquisitionId, gate, passed, renewal }));
    yield* Effect.addFinalizer(() =>
      Effect.gen(function* () {
        yield* Fiber.interrupt(renewal);

        if (!(yield* Ref.get(passed))) {
          yield* release.pipe(
            Effect.catchAll(() =>
              Effect.logWarning("Redis mutex scoped release failed; lease expiry will release it."),
            ),
          );
        }

        yield* Ref.update(activeLease, (active) =>
          Option.filter(active, (lease) => lease.acquisitionId !== acquisitionId),
        );
      }),
    );
  },
);
