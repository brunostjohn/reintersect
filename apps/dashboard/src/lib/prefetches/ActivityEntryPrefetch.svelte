<script lang="ts">
  import type { ActivityEntry } from "$lib/components/activity/types";
  import { useActivityEntryPrefetch } from "$lib/prefetches/useActivityEntryPrefetch.svelte";
  import { INTENT_PREFETCH_TTL } from "$lib/prefetches/usePrefetchIntent.svelte";

  interface Props {
    entry: ActivityEntry;
  }

  const { entry }: Props = $props();

  useActivityEntryPrefetch(() => ({ entry, ttl: INTENT_PREFETCH_TTL }));
</script>
