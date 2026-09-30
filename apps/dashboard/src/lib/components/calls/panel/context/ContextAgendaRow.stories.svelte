<script module lang="ts">
  import type { CallAgendaItem } from "$lib/components/calls/types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import CallStoryFrame from "$lib/components/calls/stories/CallStoryFrame.svelte";
  import { STORY_AGENDA } from "$lib/components/calls/stories/liveFixtures";
  import ContextAgendaRow from "./ContextAgendaRow.svelte";

  const [question, promise, point] = STORY_AGENDA.open.items;
  const [covered] = STORY_AGENDA.allCovered.items;
  const long = point && {
    ...point,
    text: "Whether the invite email moves with the pricing page, and who tells the design partners before the beta opens",
  };

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Context agenda row",
    component: ContextAgendaRow,
  });
</script>

<script lang="ts">
  import { setIsPhoneContext } from "@reintersect/ui";

  setIsPhoneContext();
</script>

{#snippet row(item: CallAgendaItem | undefined, ticking = false, width = 360)}
  <CallStoryFrame class="p-4">
    <div style:width="{width}px" class="max-w-full px-3">
      {#if item}
        <ContextAgendaRow {item} {ticking} onopen={() => undefined} />
      {/if}
    </div>
  </CallStoryFrame>
{/snippet}

<Story asChild name="Open question">{@render row(question)}</Story>

<Story asChild name="Open promise">{@render row(promise)}</Story>

<Story asChild name="Undecided point">{@render row(point)}</Story>

<Story asChild name="Ticking">{@render row(covered, true)}</Story>

<Story asChild name="Covered">{@render row(covered)}</Story>

<Story asChild name="Without a link">
  {@render row(question ? { ...question, permalink: null } : undefined)}
</Story>

<Story asChild name="Long text wraps">{@render row(long, false, 320)}</Story>
