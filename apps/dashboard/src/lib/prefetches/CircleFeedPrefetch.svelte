<script lang="ts">
  import { getInitialCircleFeedQuery } from "@reintersect/zero";
  import { usePrefetch } from "@reintersect/zero-svelte";
  import { INTENT_PREFETCH_TTL } from "$lib/prefetches/usePrefetchIntent.svelte";
  import { useCircleFeedPageSize } from "$lib/stores/circleFeedPageSize";

  interface Props {
    teamId: string;
  }

  const { teamId }: Props = $props();
  const pageSize = useCircleFeedPageSize();

  usePrefetch(() => ({
    queries: getInitialCircleFeedQuery({ limit: pageSize, teamId }),
    ttl: INTENT_PREFETCH_TTL,
  }));
</script>
