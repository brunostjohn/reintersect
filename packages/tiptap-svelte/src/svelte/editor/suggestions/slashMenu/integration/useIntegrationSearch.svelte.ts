import type { IntegrationSlashAdapter } from "./types.ts";
import { createQuery } from "@tanstack/svelte-query";
import { Debounced } from "runed";

const SEARCH_DEBOUNCE_MS = 200;

interface UseIntegrationSearchOptions {
  readonly adapter: () => IntegrationSlashAdapter;
  readonly appId: () => string;
  readonly kind: () => string;
  readonly query: () => string;
}

export const useIntegrationSearch = (options: UseIntegrationSearchOptions) => {
  const term = $derived(options.query().trim());
  const debounced = new Debounced(() => term, SEARCH_DEBOUNCE_MS);
  const query = createQuery(() =>
    options.adapter().searchQueryOptions({
      appId: options.appId(),
      kind: options.kind(),
      query: debounced.current,
    }),
  );
  const mismatched = $derived(term !== debounced.current);
  const results = $derived(mismatched ? [] : (query.data ?? []));

  return {
    query,
    get current() {
      return {
        term,
        results,
        waiting: mismatched || (query.isPending && !query.data),
        failure: query.isError && !mismatched && results.length === 0,
      };
    },
    retry: () => {
      if (!query.isFetching) void query.refetch();
    },
  };
};
