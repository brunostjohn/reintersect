<script lang="ts">
  import type { RecapPanelControls } from "@reintersect/recap-svelte";
  import type { HeaderSlots } from "./types";
  import { RecapDocument, segmentTimes } from "@reintersect/recap-svelte";
  import {
    RECAP_PEOPLE,
    recapCallFixture,
    recapTranscriptFixture,
  } from "@reintersect/recap-svelte/fixtures";

  interface Props {
    slots: HeaderSlots;
  }

  const { slots }: Props = $props();

  const call = recapCallFixture({ people: RECAP_PEOPLE });
  const citeTimes = segmentTimes(recapTranscriptFixture);

  let scroller = $state<HTMLElement | null>(null);
</script>

{#snippet headerActions(_controls: RecapPanelControls)}
  {@render slots.actions()}
{/snippet}

<div class="flex h-full min-h-0 w-full flex-col" data-activity-live="recap">
  <div class="shrink-0 px-3 pt-2 [@container_activity_(min-width:48rem)]:hidden">
    {@render slots.leading()}
  </div>
  <div
    bind:this={scroller}
    class="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain"
  >
    <RecapDocument
      {call}
      {citeTimes}
      pageScroller={scroller}
      onRetrySummary={() => undefined}
      actions={headerActions}
      reason={slots.reason}
    />
  </div>
</div>
