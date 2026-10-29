<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import StoryNodesHarness from "#svelte/nodes/story/StoryNodesHarness.svelte";
  import { privateSectionStory, STORY_FIXTURE_GATES } from "#svelte/nodes/story/storiesFixtures.ts";
  import PrivateSectionNode from "./PrivateSectionNode.svelte";
  import {
    PRIVATE_HEADING_FIRST_STORY,
    PRIVATE_HEADING_SIZES_STORY,
    PRIVATE_LIST_FIRST_STORY,
    PRIVATE_PARAGRAPH_FIRST_STORY,
  } from "./privateSectionFixtures.ts";

  const { Story } = defineMeta({
    title: "Tiptap/Nodes/Story/Private section",
    component: PrivateSectionNode,
  });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const findLock = ({ canvasElement }: PlayContext) =>
    waitFor(() => {
      const found = canvasElement.querySelector<HTMLElement>("button[data-story-private-lock]");

      expect(found).not.toBeNull();

      return found as HTMLElement;
    });

  const focusLock = async (context: PlayContext) => {
    const lock = await findLock(context);

    await userEvent.tab();
    await expect(lock).toHaveFocus();
    await expect(
      await within(document.body).findByText(
        m.editor_stories_gate_tooltip_circle({ circle: "Design" }),
        {},
        { timeout: 3000 },
      ),
    ).toBeVisible();
  };

  const openPopover = async (context: PlayContext) => {
    await userEvent.click(await findLock(context));
    await expect(
      await within(document.body).findByText(m.editor_stories_gate_audience_title()),
    ).toBeVisible();
  };
</script>

<Story name="Circle">
  <StoryNodesHarness content={privateSectionStory(STORY_FIXTURE_GATES.circle)} mode="static" />
</Story>

<Story name="Pair">
  <StoryNodesHarness content={privateSectionStory(STORY_FIXTURE_GATES.pair)} mode="static" />
</Story>

<Story name="Agent chat">
  <StoryNodesHarness content={privateSectionStory(STORY_FIXTURE_GATES.agentChat)} mode="static" />
</Story>

<Story name="Member">
  <StoryNodesHarness content={privateSectionStory(STORY_FIXTURE_GATES.member)} mode="static" />
</Story>

<Story name="Heading first">
  <StoryNodesHarness content={PRIVATE_HEADING_FIRST_STORY} mode="both" />
</Story>

<Story name="Large and small headings first">
  <StoryNodesHarness content={PRIVATE_HEADING_SIZES_STORY} mode="both" />
</Story>

<Story name="Paragraph first">
  <StoryNodesHarness content={PRIVATE_PARAGRAPH_FIRST_STORY} mode="both" />
</Story>

<Story name="List first">
  <StoryNodesHarness content={PRIVATE_LIST_FIRST_STORY} mode="both" />
</Story>

<Story name="Lock focused" play={focusLock}>
  <StoryNodesHarness content={PRIVATE_HEADING_FIRST_STORY} mode="static" />
</Story>

<Story name="Popover open" play={openPopover}>
  <StoryNodesHarness content={PRIVATE_HEADING_FIRST_STORY} mode="static" widen />
</Story>

<Story name="Audience loading">
  <StoryNodesHarness
    content={privateSectionStory(STORY_FIXTURE_GATES.circle)}
    mode="static"
    audience="loading"
  />
</Story>

<Story name="Audience error">
  <StoryNodesHarness
    content={privateSectionStory(STORY_FIXTURE_GATES.circle)}
    mode="static"
    audience="error"
  />
</Story>

<Story name="No adapter">
  <StoryNodesHarness
    content={privateSectionStory(STORY_FIXTURE_GATES.circle)}
    mode="static"
    audience="none"
  />
</Story>

<Story name="Show to everyone">
  <StoryNodesHarness content={privateSectionStory(STORY_FIXTURE_GATES.circle)} mode="both" widen />
</Story>

<Story name="Live editor">
  <StoryNodesHarness content={privateSectionStory(STORY_FIXTURE_GATES.pair)} mode="both" />
</Story>

<Story name="Light mode" parameters={{ darkMode: { current: "light" } }}>
  <StoryNodesHarness
    content={privateSectionStory(STORY_FIXTURE_GATES.circle)}
    mode="static"
    widen
  />
  <StoryNodesHarness content={privateSectionStory(STORY_FIXTURE_GATES.member)} mode="static" />
</Story>
