import { AsyncLocalStorage } from "node:async_hooks";
import { Effect } from "effect";

// biome-ignore lint/suspicious/noExplicitAny: type erasure is intentional for deferred storage
export const deferredJobStore = new AsyncLocalStorage<Effect.Effect<any, any, any>[]>();

export const defer = <R>(
  ...effects: Effect.Effect<any, any, R>[]
): Effect.Effect<void, unknown, R> =>
  Effect.suspend(() => {
    const store = deferredJobStore.getStore();
    if (store) {
      // biome-ignore lint/suspicious/noExplicitAny: type erasure for storage
      store.push(...(effects as Effect.Effect<any, any, any>[]));
      return Effect.void as Effect.Effect<void, unknown, R>;
    }

    return Effect.gen(function* () {
      yield* Effect.logWarning("Effect was deferred outside of defer context, running immediately");
      return yield* Effect.all(effects);
    }).pipe(Effect.asVoid);
  });
