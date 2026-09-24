import { Effect } from "effect";
import { APIClient, ReintersectClientRuntime } from "$lib/effect";

export const askSearch = async <A>(
  ask: (client: Effect.Effect.Success<typeof APIClient>) => Effect.Effect<A, unknown>,
  signal: AbortSignal,
) => {
  try {
    return await ReintersectClientRuntime.runPromise(Effect.flatMap(APIClient, ask), { signal });
  } catch (error) {
    if (signal.aborted) throw new DOMException("A newer request replaced this one", "AbortError");
    throw error;
  }
};
