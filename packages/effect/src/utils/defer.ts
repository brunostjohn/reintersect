import { AsyncLocalStorage } from "node:async_hooks";
import { Array, Duration, Effect, FiberRef, FiberSet, Option, Tracer } from "effect";
import { CurrentProduct } from "#product";

export const DEFERRED_SHUTDOWN_GRACE_PERIOD = Duration.seconds(10);

// biome-ignore lint/suspicious/noExplicitAny: type erasure is intentional for deferred storage
export const deferredJobStore = new AsyncLocalStorage<Effect.Effect<any, any, any>[]>();

export const defer = <R>(
  ...effects: Effect.Effect<unknown, unknown, R>[]
): Effect.Effect<void, unknown, R> =>
  Effect.gen(function* () {
    const store = deferredJobStore.getStore();
    const product = yield* FiberRef.get(CurrentProduct);
    if (store) {
      const linkedSpan = yield* Effect.option(Effect.currentSpan).pipe(
        Effect.map(
          Option.map(({ sampled, spanId, traceId }) =>
            Tracer.externalSpan({ sampled, spanId, traceId }),
          ),
        ),
      );
      const deferredEffects = Option.match(linkedSpan, {
        onNone: () => Array.map(effects, Effect.locally(CurrentProduct, product)),
        onSome: (span) =>
          Array.map(effects, (effect) =>
            Effect.linkSpans(effect, span).pipe(Effect.locally(CurrentProduct, product)),
          ),
      });

      // biome-ignore lint/suspicious/noExplicitAny: type erasure for storage
      store.push(...(deferredEffects as Effect.Effect<any, any, any>[]));
      return;
    }

    yield* Effect.logWarning("Effect was deferred outside of defer context, running immediately");
    yield* Effect.all(effects);
  });

export const drainDeferredFibers = Effect.fn("defer.drainFibers")(function* <A, E>(
  fibers: FiberSet.FiberSet<A, E>,
) {
  const drained = yield* FiberSet.awaitEmpty(fibers).pipe(
    Effect.timeoutOption(DEFERRED_SHUTDOWN_GRACE_PERIOD),
  );

  yield* Effect.logWarning("Deferred effects exceeded the shutdown grace period").pipe(
    Effect.when(() => Option.isNone(drained)),
  );
  yield* FiberSet.clear(fibers);
});
