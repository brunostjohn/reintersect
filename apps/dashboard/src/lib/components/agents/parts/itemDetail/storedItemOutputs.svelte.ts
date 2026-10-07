import type { QueryClient } from "@tanstack/svelte-query";
import type { StoredItemOutput, StoredItemOutputLoader, StoredItemOutputRequest } from "./types";
import { createQuery, useQueryClient } from "@tanstack/svelte-query";
import { Option } from "effect";
import { getContext, setContext } from "svelte";
import { UNPERSISTED_QUERY_META } from "$lib/queryPersistence";
import { loadStoredItemOutput } from "./storedItemOutputLoader";

const STORED_ITEM_OUTPUTS_KEY = Symbol("agent-stored-item-outputs");

interface StoredItemOutputs {
  readonly load: StoredItemOutputLoader;
  readonly queryClient: QueryClient;
}

interface StoredItemOutputOptions extends StoredItemOutputRequest {
  readonly enabled: boolean;
}

export const provideStoredItemOutputs = ({
  load = loadStoredItemOutput,
  queryClient = useQueryClient(),
}: Partial<StoredItemOutputs> = {}) =>
  setContext<StoredItemOutputs>(STORED_ITEM_OUTPUTS_KEY, { load, queryClient });

export const useStoredItemOutput = (getOptions: () => StoredItemOutputOptions) => {
  const outputs = getContext<StoredItemOutputs | undefined>(STORED_ITEM_OUTPUTS_KEY);

  if (outputs === undefined) return Option.none<StoredItemOutput>();

  const options = $derived(getOptions());
  const query = createQuery(
    () => ({
      queryKey: ["agents", "itemOutput", options.conversationId, options.itemId] as const,
      queryFn: ({ queryKey: [, , conversationId, itemId], signal }) =>
        outputs.load({ conversationId, itemId }, signal),
      enabled: options.enabled,
      staleTime: Number.POSITIVE_INFINITY,
      retry: false,
      refetchOnWindowFocus: false,
      meta: UNPERSISTED_QUERY_META,
    }),
    () => outputs.queryClient,
  );

  return Option.some<StoredItemOutput>({
    get output() {
      return query.isSuccess ? Option.some<unknown>(query.data) : Option.none<unknown>();
    },
    get failed() {
      return query.isError && !query.isFetching;
    },
    retry: () => void query.refetch(),
  });
};
