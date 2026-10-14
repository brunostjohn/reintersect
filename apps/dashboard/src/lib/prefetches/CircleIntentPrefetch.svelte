<script lang="ts">
  import type { CircleChatView } from "$lib/components/circleChat/shell/types";
  import { useCircleIntentPrefetch } from "$lib/prefetches/useCircleIntentPrefetch.svelte";
  import { INTENT_PREFETCH_TTL } from "$lib/prefetches/usePrefetchIntent.svelte";

  interface Props {
    slug: string;
    teamId?: string;
    view?: CircleChatView;
  }

  const { slug, teamId, view }: Props = $props();

  useCircleIntentPrefetch(() => ({ target: { slug, teamId, view }, ttl: INTENT_PREFETCH_TTL }));
</script>
