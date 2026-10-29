<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import StoryNodesHarness from "#svelte/nodes/story/StoryNodesHarness.svelte";
  import { HIDDEN_ANCHORS_STORY } from "#svelte/nodes/story/storiesFixtures.ts";
  import HiddenBlockNode from "./HiddenBlockNode.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/Nodes/Story/Hidden anchors",
    component: HiddenBlockNode,
  });
</script>

<Story name="Between paragraphs">
  <StoryNodesHarness content={HIDDEN_ANCHORS_STORY} mode="both" />
</Story>

<Story name="Light mode" parameters={{ darkMode: { current: "light" } }}>
  <StoryNodesHarness content={HIDDEN_ANCHORS_STORY} mode="both" />
</Story>
