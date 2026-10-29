<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { BUBBLE_STORY } from "#svelte/nodes/story/affordanceFixtures.ts";
  import StoryAffordancesHarness from "#svelte/nodes/story/StoryAffordancesHarness.svelte";
  import StoryBubbleMenu from "./StoryBubbleMenu.svelte";
  import { NESTED_GATE_STORY } from "./storyBubbleMenuFixtures.ts";

  const { Story } = defineMeta({
    title: "Tiptap/Editor/Story bubble menu",
    component: StoryBubbleMenu,
  });
</script>

<Story name="Text selection">
  <StoryAffordancesHarness content={BUBBLE_STORY} mode="live" select={{ from: "behind a flag" }} />
</Story>

<Story name="Inside a private section">
  <StoryAffordancesHarness
    content={BUBBLE_STORY}
    mode="live"
    select={{ from: "release checklist" }}
  />
</Story>

<Story name="Gated text">
  <StoryAffordancesHarness content={BUBBLE_STORY} mode="live" select={{ from: "founder rate" }} />
</Story>

<Story name="Gate mark inside a private section">
  <StoryAffordancesHarness
    content={NESTED_GATE_STORY}
    mode="live"
    select={{ from: "offer is still being signed" }}
  />
</Story>

<Story name="Across a section and its gated words">
  <StoryAffordancesHarness
    content={NESTED_GATE_STORY}
    mode="live"
    select={{ from: "launch copy", to: "Grace's offer" }}
  />
</Story>

<Story name="Sentence beside gated text">
  <StoryAffordancesHarness
    content={BUBBLE_STORY}
    mode="live"
    select={{ from: "iOS beta on Friday." }}
  />
</Story>

<Story name="Partly selected blocks">
  <StoryAffordancesHarness
    content={BUBBLE_STORY}
    mode="live"
    select={{ from: "behind a flag", to: "TestFlight" }}
  />
</Story>

<Story name="Whole blocks">
  <StoryAffordancesHarness
    content={BUBBLE_STORY}
    mode="live"
    select={{ from: "Push notifications", to: "the listing is in review." }}
  />
</Story>

<Story name="Without Make private">
  <StoryAffordancesHarness
    content={BUBBLE_STORY}
    mode="live"
    narrow={false}
    select={{ from: "behind a flag" }}
  />
</Story>

<Story name="Light mode" parameters={{ darkMode: { current: "light" } }}>
  <StoryAffordancesHarness content={BUBBLE_STORY} mode="live" select={{ from: "behind a flag" }} />
  <StoryAffordancesHarness
    content={BUBBLE_STORY}
    mode="live"
    select={{ from: "release checklist" }}
  />
</Story>
