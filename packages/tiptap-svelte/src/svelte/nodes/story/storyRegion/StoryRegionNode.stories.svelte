<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import StoryNodesHarness from "#svelte/nodes/story/StoryNodesHarness.svelte";
  import { FULL_STORY } from "#svelte/nodes/story/storiesFixtures.ts";
  import StoryRegionNode from "./StoryRegionNode.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/Nodes/Story/Region label",
    component: StoryRegionNode,
  });
</script>

{#snippet labels()}
  <div class="tiptapEditor w-full max-w-2xl bg-background p-6 text-foreground">
    <StoryRegionNode kind="now" />
    <p>Ada owns the release checklist and the store listing is in review.</p>
    <StoryRegionNode kind="history" />
    <p>The first TestFlight build went out on October 3.</p>
  </div>
{/snippet}

<Story name="Now and History">{@render labels()}</Story>

<Story name="In a story">
  <StoryNodesHarness content={FULL_STORY} mode="live" />
</Story>

<Story name="Light mode" parameters={{ darkMode: { current: "light" } }}>{@render labels()}</Story>
