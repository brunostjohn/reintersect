<script lang="ts">
  import { useIsPhone } from "@reintersect/ui";
  import { getInitialCircleFeedQuery, queries } from "@reintersect/zero";
  import { usePrefetch } from "@reintersect/zero-svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { feedImagePreloads } from "$lib/prefetches/feedImagePreloads";
  import { INTENT_PREFETCH_TTL } from "$lib/prefetches/usePrefetchIntent.svelte";
  import { useCircleFeedPageSize } from "$lib/stores/circleFeedPageSize";

  interface Props {
    teamId: string;
  }

  const { teamId }: Props = $props();

  const pageSize = useCircleFeedPageSize();

  usePrefetch(() => ({
    queries: queries.appStreams.forCircle({ teamId }),
    ttl: INTENT_PREFETCH_TTL,
  }));

  const isPhone = useIsPhone();
  const feed = useZeroQuery(
    () => getInitialCircleFeedQuery({ limit: pageSize, teamId }),
    () => ({ ttl: INTENT_PREFETCH_TTL }),
  );
  const images = $derived(
    feedImagePreloads(
      (feed.current ?? []).flatMap(({ post }) => (post ? [post] : [])),
      isPhone.current,
    ),
  );
</script>

<svelte:head>
  {#each images as preload (preload.imagesrcset ?? preload.href)}
    <link rel="preload" as="image" {...preload} fetchpriority="low">
  {/each}
</svelte:head>
