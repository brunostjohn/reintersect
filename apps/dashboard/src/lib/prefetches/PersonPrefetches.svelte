<script lang="ts">
  import { useDmPrefetch } from "$lib/prefetches/useDmPrefetch.svelte";
  import { INTENT_PREFETCH_TTL } from "$lib/prefetches/usePrefetchIntent.svelte";

  interface Props {
    id: string;
  }

  const { id }: Props = $props();

  useDmPrefetch(() => ({ personId: id, ttl: INTENT_PREFETCH_TTL }));
</script>
