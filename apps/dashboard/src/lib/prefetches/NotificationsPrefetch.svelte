<script lang="ts">
  import { getInitialNotificationsPageQuery } from "@reintersect/zero";
  import { usePrefetch } from "@reintersect/zero-svelte";
  import { INTENT_PREFETCH_TTL } from "$lib/prefetches/usePrefetchIntent.svelte";

  const _notificationsPrefetch = usePrefetch(() => ({
    queries: getInitialNotificationsPageQuery(),
    ttl: INTENT_PREFETCH_TTL,
  }));
</script>
