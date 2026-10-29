<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import StoryNodesHarness from "./StoryNodesHarness.svelte";
  import { FULL_STORY, HIDDEN_ANCHORS_STORY } from "./storiesFixtures.ts";

  const { Story } = defineMeta({
    title: "Tiptap/Nodes/Story/Document",
    component: StoryNodesHarness,
  });
</script>

<Story name="Static and live" args={{ content: FULL_STORY, mode: "both" }} />

<Story name="Static first paint" args={{ content: FULL_STORY, mode: "static" }} />

<Story name="Live editor" args={{ content: FULL_STORY, mode: "live", widen: true }} />

<Story name="Read only" args={{ content: FULL_STORY, mode: "live", editable: false }} />

<Story name="Hidden anchors" args={{ content: HIDDEN_ANCHORS_STORY, mode: "both" }} />

<Story
  name="Light mode"
  args={{ content: FULL_STORY, mode: "both" }}
  parameters={{ darkMode: { current: "light" } }}
/>
