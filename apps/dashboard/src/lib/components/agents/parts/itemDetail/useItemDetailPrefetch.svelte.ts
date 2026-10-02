import { getAgentChainItemDetailQuery } from "@reintersect/zero";
import { usePrefetch } from "@reintersect/zero-svelte";
import { INTENT_PREFETCH_TTL } from "$lib/prefetches/usePrefetchIntent.svelte";

interface ItemDetailPrefetchOptions {
  conversationId: string;
  itemId: string;
  active: boolean;
}

export const useItemDetailPrefetch = (getOptions: () => ItemDetailPrefetchOptions) => {
  const options = $derived(getOptions());
  const conversationId = $derived(options.conversationId);
  const itemId = $derived(options.itemId);
  const active = $derived(options.active);

  usePrefetch(() => ({
    queries: active ? getAgentChainItemDetailQuery({ conversationId, itemId }) : undefined,
    ttl: INTENT_PREFETCH_TTL,
  }));
};
