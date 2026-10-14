<script lang="ts">
  import { queries } from "@reintersect/zero";
  import { usePrefetch } from "@reintersect/zero-svelte";
  import RememberedPanePrefetch from "$lib/prefetches/RememberedPanePrefetch.svelte";
  import {
    useCircleChatPrefetch,
    useCircleChatStreamPrefetch,
  } from "$lib/prefetches/useCircleChatPrefetch.svelte";
  import { useCircleFeedPrefetch } from "$lib/prefetches/useCircleFeedPrefetch.svelte";
  import { INTENT_PREFETCH_TTL } from "$lib/prefetches/usePrefetchIntent.svelte";

  interface Props {
    slug: string;
    teamId: string;
    chat?: boolean;
    entry?: boolean;
  }

  const { slug, teamId, chat = false, entry = false }: Props = $props();

  const _thisCirclePrefetch = usePrefetch(() => ({
    ttl: INTENT_PREFETCH_TTL,
    queries: queries.circles.thisCircle({ circleSlug: slug }),
  }));

  useCircleFeedPrefetch({
    ttl: INTENT_PREFETCH_TTL,
    getTarget: () => (chat ? undefined : { circleSlug: slug, teamId }),
  });

  useCircleChatStreamPrefetch(() => ({
    ttl: INTENT_PREFETCH_TTL,
    teamId: chat && !entry ? teamId : undefined,
  }));

  useCircleChatPrefetch(() => ({
    ttl: INTENT_PREFETCH_TTL,
    teamId: chat && entry ? teamId : undefined,
  }));
</script>

{#if chat && entry}
  <RememberedPanePrefetch {teamId} />
{/if}
