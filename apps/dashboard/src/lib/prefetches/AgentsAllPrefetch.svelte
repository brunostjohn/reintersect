<script lang="ts">
  import { getInitialAgentConversationsPageQuery } from "@reintersect/zero";
  import { usePrefetch } from "@reintersect/zero-svelte";
  import { INTENT_PREFETCH_TTL } from "$lib/prefetches/usePrefetchIntent.svelte";

  const _conversationsPrefetch = usePrefetch(() => ({
    queries: getInitialAgentConversationsPageQuery(),
    ttl: INTENT_PREFETCH_TTL,
  }));
</script>
