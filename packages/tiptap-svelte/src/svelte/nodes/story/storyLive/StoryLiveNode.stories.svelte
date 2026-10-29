<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { LIVE_BLOCKS_STORY } from "#svelte/nodes/story/affordanceFixtures.ts";
  import StoryAffordancesHarness from "#svelte/nodes/story/StoryAffordancesHarness.svelte";
  import StoryLiveNode from "./StoryLiveNode.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/Nodes/Story/Live block",
    component: StoryLiveNode,
  });
</script>

<Story name="Static and live">
  <StoryAffordancesHarness content={LIVE_BLOCKS_STORY} blocks />
</Story>

<Story name="Without adapter components">
  <StoryAffordancesHarness content={LIVE_BLOCKS_STORY} />
</Story>

<Story name="No adapter">
  <StoryAffordancesHarness content={LIVE_BLOCKS_STORY} adapter={false} />
</Story>

<Story name="Light mode" parameters={{ darkMode: { current: "light" } }}>
  <StoryAffordancesHarness content={LIVE_BLOCKS_STORY} blocks />
</Story>
