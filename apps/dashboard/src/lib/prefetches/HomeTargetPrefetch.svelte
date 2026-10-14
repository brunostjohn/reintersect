<script lang="ts">
  import type { HomeTarget } from "$lib/components/home/homeLines";
  import { useHomeTargetPrefetch } from "$lib/prefetches/useHomeTargetPrefetch.svelte";
  import { INTENT_PREFETCH_TTL } from "$lib/prefetches/usePrefetchIntent.svelte";

  interface Props {
    target: HomeTarget;
  }

  const { target }: Props = $props();

  useHomeTargetPrefetch(() => ({ target, ttl: INTENT_PREFETCH_TTL }));
</script>
