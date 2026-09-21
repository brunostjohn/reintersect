import { queries } from "@reintersect/zero";
import { usePrefetch } from "@reintersect/zero-svelte";
import { INTENT_PREFETCH_TTL, usePrefetchIntent } from "./usePrefetchIntent.svelte";

const RECENT_SEARCHES_LIMIT = 30;

export const useSearchPrefetchIntent = () => {
  const intent = usePrefetchIntent();

  const _recentSearchesPrefetch = usePrefetch(() => ({
    queries: intent.active ? queries.searches({ limit: RECENT_SEARCHES_LIMIT }) : undefined,
    ttl: INTENT_PREFETCH_TTL,
  }));

  return intent;
};
