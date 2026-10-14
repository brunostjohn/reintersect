import type { ManagedRuntime } from "effect";
import { Effect } from "effect";
import { APIClient, ReintersectClientRuntime } from "$lib/effect";

type SearchServices = ManagedRuntime.ManagedRuntime.Context<typeof ReintersectClientRuntime>;

export const runSearch = async <A>(
  search: Effect.Effect<A, unknown, SearchServices>,
  signal: AbortSignal,
) => {
  try {
    return await ReintersectClientRuntime.runPromise(search, { signal });
  } catch (error) {
    // i18n-ignore: abort reason, never rendered
    if (signal.aborted) throw new DOMException("A newer request replaced this one", "AbortError");
    throw error;
  }
};

export const askSearch = <A>(
  ask: (client: Effect.Effect.Success<typeof APIClient>) => Effect.Effect<A, unknown>,
  signal: AbortSignal,
) => runSearch(Effect.flatMap(APIClient, ask), signal);
