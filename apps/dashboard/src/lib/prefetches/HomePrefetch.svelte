<script lang="ts">
  import { queries } from "@reintersect/zero";
  import { usePrefetch } from "@reintersect/zero-svelte";
  import { HomeArrival } from "$lib/components/home/homeArrival.svelte";
  import { INTENT_PREFETCH_TTL } from "$lib/prefetches/usePrefetchIntent.svelte";

  const arrival = new HomeArrival();

  const _statusChangesPrefetch = usePrefetch(() => ({
    queries: arrival.sinceArgs ? queries.home.sinceStatusChanges(arrival.sinceArgs) : undefined,
    ttl: INTENT_PREFETCH_TTL,
  }));
  const _agentRunsPrefetch = usePrefetch(() => ({
    queries: arrival.sinceArgs ? queries.home.sinceAgentRuns(arrival.sinceArgs) : undefined,
    ttl: INTENT_PREFETCH_TTL,
  }));
  const _riverPrefetch = usePrefetch(() => ({
    queries: arrival.sinceArgs ? queries.home.riverItems(arrival.sinceArgs) : undefined,
    ttl: INTENT_PREFETCH_TTL,
  }));
  const _aroundPrefetch = usePrefetch(() => ({
    queries: arrival.sinceArgs ? queries.home.aroundCircles(arrival.sinceArgs) : undefined,
    ttl: INTENT_PREFETCH_TTL,
  }));
  const _briefPrefetch = usePrefetch(() => ({
    queries: arrival.briefArgs ? queries.home.brief(arrival.briefArgs) : undefined,
    ttl: INTENT_PREFETCH_TTL,
  }));
  const _needsYouPrefetch = usePrefetch(() => ({
    queries: queries.activity.openRequestCount(),
    ttl: INTENT_PREFETCH_TTL,
  }));
</script>
