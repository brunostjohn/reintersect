import { AsyncLocalStorage } from "node:async_hooks";
import { Effect } from "effect";

// biome-ignore lint/suspicious/noExplicitAny: type erasure is intentional for deferred storage
export const deferredJobStore = new AsyncLocalStorage<Effect.Effect<any, any, any>[]>();

export const defer = <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<void, E, R> =>
  Effect.suspend(() => {
    const store = deferredJobStore.getStore();
    if (store) {
      // biome-ignore lint/suspicious/noExplicitAny: type erasure for storage
      store.push(effect as Effect.Effect<any, any, any>);
      return Effect.void;
    }
    return Effect.gen(function* () {
      yield* Effect.logWarning("Effect was deferred outside of defer context, running immediately");
      return yield* effect;
    }).pipe(Effect.asVoid);
  });
