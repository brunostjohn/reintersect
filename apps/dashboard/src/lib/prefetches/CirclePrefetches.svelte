<script lang="ts">
  import { queries } from "@reintersect/zero";
  import { usePrefetch } from "@reintersect/zero-svelte";
  import { useCircleFeedPrefetch } from "$lib/prefetches/useCircleFeedPrefetch.svelte";
  import { INTENT_PREFETCH_TTL } from "$lib/prefetches/usePrefetchIntent.svelte";

  interface Props {
    slug: string;
    teamId: string;
  }

  const { slug, teamId }: Props = $props();

  const _thisCirclePrefetch = usePrefetch(() => ({
    ttl: INTENT_PREFETCH_TTL,
    queries: queries.circles.thisCircle({ circleSlug: slug }),
  }));

  useCircleFeedPrefetch({
    ttl: INTENT_PREFETCH_TTL,
    getTarget: () => ({ circleSlug: slug, teamId }),
  });
</script>
