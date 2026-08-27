import type { QueryClient } from "@tanstack/svelte-query";
import { Effect } from "effect";
import { eq, ModelRPCClient } from "$lib/effect";

export const availableModelsQueryKey = (userId: string) => ["available-models", userId];

export const availableModelsQueryOptions = (userId: string) =>
  eq.queryOptions({
    queryKey: availableModelsQueryKey(userId),
    queryFn: Effect.fnUntraced(function* () {
      const client = yield* ModelRPCClient;

      return yield* client.GetAvailableModels();
    }),
  });

export const refreshAvailableModels = (queryClient: QueryClient, userId: string) =>
  queryClient.invalidateQueries({
    queryKey: availableModelsQueryKey(userId),
    refetchType: "all",
  });
