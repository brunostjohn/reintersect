<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import {
    FAILED_RUNS,
    PROMPT_ASKED,
    PROMPT_DRAFT_EMPTY,
    PROMPT_DRAFT_TYPED,
    PROMPT_IN_PRIVATE_SECTION,
  } from "#svelte/nodes/story/affordanceFixtures.ts";
  import StoryAffordancesHarness from "#svelte/nodes/story/StoryAffordancesHarness.svelte";
  import AgentPromptNode from "./AgentPromptNode.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/Nodes/Story/Agent prompt",
    component: AgentPromptNode,
  });
</script>

<Story name="Draft empty">
  <StoryAffordancesHarness content={PROMPT_DRAFT_EMPTY} />
</Story>

<Story name="Draft typed">
  <StoryAffordancesHarness content={PROMPT_DRAFT_TYPED} />
</Story>

<Story name="Asked and writing">
  <StoryAffordancesHarness content={PROMPT_ASKED} />
</Story>

<Story name="Failed">
  <StoryAffordancesHarness content={PROMPT_DRAFT_TYPED} runs={FAILED_RUNS} />
</Story>

<Story name="Inside a private section">
  <StoryAffordancesHarness content={PROMPT_IN_PRIVATE_SECTION} />
</Story>

<Story name="Read only viewer">
  <StoryAffordancesHarness content={PROMPT_DRAFT_TYPED} mode="live" editable={false} />
</Story>

<Story name="No adapter">
  <StoryAffordancesHarness content={PROMPT_DRAFT_TYPED} adapter={false} />
</Story>

<Story name="Light mode" parameters={{ darkMode: { current: "light" } }}>
  <StoryAffordancesHarness content={PROMPT_DRAFT_TYPED} mode="live" />
  <StoryAffordancesHarness content={PROMPT_ASKED} mode="live" />
  <StoryAffordancesHarness content={PROMPT_DRAFT_TYPED} mode="live" runs={FAILED_RUNS} />
</Story>
