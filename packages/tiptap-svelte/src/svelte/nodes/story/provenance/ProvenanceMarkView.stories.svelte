<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { CITED_STORY } from "#svelte/nodes/story/affordanceFixtures.ts";
  import StoryAffordancesHarness from "#svelte/nodes/story/StoryAffordancesHarness.svelte";
  import ProvenanceMarkView from "./ProvenanceMarkView.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/Nodes/Story/Citations",
    component: ProvenanceMarkView,
  });
</script>

<Story name="Live editor">
  <StoryAffordancesHarness content={CITED_STORY} mode="live" citations />
</Story>

<Story name="Static and live">
  <StoryAffordancesHarness content={CITED_STORY} citations />
</Story>

<Story name="Read only editor">
  <StoryAffordancesHarness content={CITED_STORY} mode="live" citations editable={false} />
</Story>

<Story name="Without a citation adapter">
  <StoryAffordancesHarness content={CITED_STORY} mode="live" />
</Story>

<Story name="Light mode" parameters={{ darkMode: { current: "light" } }}>
  <StoryAffordancesHarness content={CITED_STORY} mode="live" citations />
</Story>
