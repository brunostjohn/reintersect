<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, waitFor } from "storybook/test";
  import { MESSAGE_RUN_STORY } from "#svelte/nodes/story/affordanceFixtures.ts";
  import StoryAffordancesHarness from "#svelte/nodes/story/StoryAffordancesHarness.svelte";
  import MessageRunNode from "./MessageRunNode.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/Nodes/Story/Message run",
    component: MessageRunNode,
  });
</script>

<Story name="Static and live">
  <StoryAffordancesHarness content={MESSAGE_RUN_STORY} blocks />
</Story>

<Story
  name="Every message gone"
  play={async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelector("[data-story-message-run-gone]")).not.toBeNull(),
    );
    for (const wrapper of canvasElement.querySelectorAll("[data-story-message-run]")) {
      await expect(wrapper.getBoundingClientRect().height).toBe(0);
    }
  }}
>
  <StoryAffordancesHarness content={MESSAGE_RUN_STORY} blocks goneRuns />
</Story>

<Story name="Without adapter component">
  <StoryAffordancesHarness content={MESSAGE_RUN_STORY} />
</Story>

<Story name="Light mode" parameters={{ darkMode: { current: "light" } }}>
  <StoryAffordancesHarness content={MESSAGE_RUN_STORY} blocks />
</Story>
