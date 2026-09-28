import type { QueryClient } from "@tanstack/svelte-query";
import { Effect } from "effect";
import { eq, ModelRPCClient } from "$lib/effect";

export const availableModelsQueryKey = (userId: string) => ["available-models", userId];

export const availableModelsQueryOptions = (userId: string, refresh = false) =>
  eq.queryOptions({
    queryKey: availableModelsQueryKey(userId),
    queryFn: Effect.fnUntraced(function* () {
      const client = yield* ModelRPCClient;

      return yield* client.GetAvailableModels({ refresh });
    }),
  });

export const refreshAvailableModels = (queryClient: QueryClient, userId: string) => {
  const queryKey = availableModelsQueryKey(userId);

  void queryClient.cancelQueries({ queryKey }, { silent: true });
  void queryClient.invalidateQueries({ queryKey, refetchType: "none" });

  return queryClient.fetchQuery(availableModelsQueryOptions(userId, true));
};
