<script lang="ts">
  import type { CircleSignal } from "$lib/components/circlesAll/circleSignals";
  import {
    CIRCLE_DISCOVER_EXCLUDE_MAX,
    CIRCLES_DISCOVER_PAGE_SIZE,
    getCirclesDiscoverPageQuery,
  } from "@reintersect/zero";
  import { usePrefetch } from "@reintersect/zero-svelte";
  import { Array } from "effect";
  import { discoverSince } from "$lib/components/circlesAll/circleDiscover.svelte";
  import { peeksNeedingYou } from "$lib/components/circlesAll/circleRanking";
  import { INTENT_PREFETCH_TTL } from "$lib/prefetches/usePrefetchIntent.svelte";

  interface Props {
    signals: ReadonlyArray<CircleSignal>;
  }

  const { signals }: Props = $props();

  const since = discoverSince(Date.now());
  const excludeTeamIds = $derived(
    Array.take(peeksNeedingYou(signals), CIRCLE_DISCOVER_EXCLUDE_MAX),
  );

  const _discoverPrefetch = usePrefetch(() => ({
    queries: getCirclesDiscoverPageQuery({
      since,
      excludeTeamIds: Array.isNonEmptyReadonlyArray(excludeTeamIds) ? excludeTeamIds : undefined,
      dir: "backward",
      limit: CIRCLES_DISCOVER_PAGE_SIZE,
      start: null,
    }),
    ttl: INTENT_PREFETCH_TTL,
  }));
</script>
