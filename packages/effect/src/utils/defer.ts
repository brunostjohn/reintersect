import { AsyncLocalStorage } from "node:async_hooks";
import { Array, Effect, Option, Tracer } from "effect";

// biome-ignore lint/suspicious/noExplicitAny: type erasure is intentional for deferred storage
export const deferredJobStore = new AsyncLocalStorage<Effect.Effect<any, any, any>[]>();

export const defer = <R>(
  ...effects: Effect.Effect<unknown, unknown, R>[]
): Effect.Effect<void, unknown, R> =>
  Effect.gen(function* () {
    const store = deferredJobStore.getStore();
    if (store) {
      const linkedSpan = yield* Effect.option(Effect.currentSpan).pipe(
        Effect.map(
          Option.map(({ sampled, spanId, traceId }) =>
            Tracer.externalSpan({ sampled, spanId, traceId }),
          ),
        ),
      );
      const deferredEffects = Option.match(linkedSpan, {
        onNone: () => effects,
        onSome: (span) => Array.map(effects, (effect) => Effect.linkSpans(effect, span)),
      });

      // biome-ignore lint/suspicious/noExplicitAny: type erasure for storage
      store.push(...(deferredEffects as Effect.Effect<any, any, any>[]));
      return;
    }

    yield* Effect.logWarning("Effect was deferred outside of defer context, running immediately");
    yield* Effect.all(effects);
  });
