<script lang="ts">
  import { getInitialPeopleEveryoneQuery } from "@reintersect/zero";
  import { usePrefetch } from "@reintersect/zero-svelte";
  import { INTENT_PREFETCH_TTL } from "$lib/prefetches/usePrefetchIntent.svelte";

  const _everyonePrefetch = usePrefetch(() => ({
    queries: getInitialPeopleEveryoneQuery(),
    ttl: INTENT_PREFETCH_TTL,
  }));
</script>
