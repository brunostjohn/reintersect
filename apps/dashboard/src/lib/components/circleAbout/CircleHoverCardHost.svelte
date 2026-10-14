<script lang="ts">
  import type { CircleChatView } from "$lib/components/circleChat/shell/types";
  import type { CircleHover } from "./circleHover.svelte";
  import CircleCardPrefetch from "$lib/prefetches/CircleCardPrefetch.svelte";
  import CircleIntentPrefetch from "$lib/prefetches/CircleIntentPrefetch.svelte";
  import CircleHoverCardLayer from "./CircleHoverCardLayer.svelte";

  interface Props {
    slug: string;
    circleHover: CircleHover;
    live?: boolean;
    link?: boolean;
    teamId?: string;
    view?: CircleChatView;
  }

  const { slug, circleHover, live = true, link = false, teamId, view }: Props = $props();
</script>

{#if live && circleHover.prefetching}
  <CircleCardPrefetch {slug} />
  {#if link}
    <CircleIntentPrefetch {slug} {teamId} {view} />
  {/if}
{/if}

{#if circleHover.hover.mounted}
  <CircleHoverCardLayer {slug} hover={circleHover.hover} />
{/if}
