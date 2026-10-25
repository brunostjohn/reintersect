import { Effect, Option, Runtime } from "effect";

const LOCK_PREFIX = "reintersect-staged:";

const localLocks = new Map<string, Effect.Semaphore>();

interface LockRequest<A, E, R> {
  readonly messageId: string;
  readonly effect: Effect.Effect<A, E, R>;
  readonly whenHeld: Option.Option<A>;
}

const localLock = (messageId: string) => {
  const existing = localLocks.get(messageId);
  if (existing !== undefined) return existing;

  const created = Effect.unsafeMakeSemaphore(1);

  localLocks.set(messageId, created);

  return created;
};

const lockManager = () =>
  Option.fromNullable(globalThis.navigator).pipe(
    Option.flatMap(({ locks }) => Option.fromNullable(locks)),
  );

const withLocalLock = <A, E, R>({ messageId, effect, whenHeld }: LockRequest<A, E, R>) =>
  Option.match(whenHeld, {
    onNone: () => localLock(messageId).withPermits(1)(effect),
    onSome: (held) =>
      localLock(messageId)
        .withPermitsIfAvailable(1)(effect)
        .pipe(Effect.map(Option.getOrElse(() => held))),
  });

const requestLock = <A, E, R>(request: LockRequest<A, E, R>) =>
  Option.match(lockManager(), {
    onNone: () => withLocalLock(request),
    onSome: (locks) =>
      Effect.flatMap(Effect.runtime<R>(), (runtime) =>
        Effect.async<A, E, R>((resume) => {
          const controller = new AbortController();
          const { whenHeld } = request;
          const options = Option.isSome(whenHeld)
            ? { ifAvailable: true }
            : { signal: controller.signal };

          void locks
            .request(`${LOCK_PREFIX}${request.messageId}`, options, (lock) => {
              if (lock === null && Option.isSome(whenHeld)) {
                resume(Effect.succeed(whenHeld.value));
                return undefined;
              }

              return Runtime.runPromiseExit(runtime)(request.effect, {
                signal: controller.signal,
              }).then(resume);
            })
            .catch(() => {
              if (!controller.signal.aborted) resume(withLocalLock(request));
            });

          return Effect.sync(() => controller.abort());
        }),
      ),
  });

export const withStagedLock = <A, E, R>(messageId: string, effect: Effect.Effect<A, E, R>) =>
  requestLock({ messageId, effect, whenHeld: Option.none() });

export const whenStagedLockFree = <A, E, R>(messageId: string, effect: Effect.Effect<A, E, R>) =>
  requestLock({
    messageId,
    effect: Effect.asSome(effect),
    whenHeld: Option.some(Option.none<A>()),
  });
