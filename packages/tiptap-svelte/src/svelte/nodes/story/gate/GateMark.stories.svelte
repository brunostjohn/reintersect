<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import StoryNodesHarness from "#svelte/nodes/story/StoryNodesHarness.svelte";
  import { GATE_MARK_STORY } from "#svelte/nodes/story/storiesFixtures.ts";
  import GateMark from "./GateMark.svelte";
  import { ADJACENT_GATES_STORY, CITED_GATE_STORY } from "./gateMarkFixtures.ts";

  const { Story } = defineMeta({
    title: "Tiptap/Nodes/Story/Gate mark",
    component: GateMark,
  });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const hoverFirstLock = async ({ canvasElement }: PlayContext) => {
    const lock = await waitFor(() => {
      const found = canvasElement.querySelector<HTMLElement>("[data-story-gate-lock]");

      expect(found).not.toBeNull();

      return found as HTMLElement;
    });

    await userEvent.hover(lock);

    await expect(
      await within(document.body).findByText(
        m.editor_stories_gate_tooltip_circle({ circle: "Design" }),
        {},
        { timeout: 3000 },
      ),
    ).toBeVisible();
  };
</script>

<Story name="In a paragraph">
  <StoryNodesHarness content={GATE_MARK_STORY} mode="static" />
</Story>

<Story name="Audience unknown">
  <StoryNodesHarness content={GATE_MARK_STORY} mode="static" audience="none" />
</Story>

<Story name="Static and live">
  <StoryNodesHarness content={GATE_MARK_STORY} mode="both" />
</Story>

<Story name="Space before a cited sentence">
  <StoryNodesHarness content={CITED_GATE_STORY} mode="both" />
</Story>

<Story name="Two audiences side by side">
  <StoryNodesHarness content={ADJACENT_GATES_STORY} mode="both" />
</Story>

<Story name="Lock hovered" play={hoverFirstLock}>
  <StoryNodesHarness content={GATE_MARK_STORY} mode="static" />
</Story>

<Story name="Light mode" parameters={{ darkMode: { current: "light" } }}>
  <StoryNodesHarness content={GATE_MARK_STORY} mode="both" />
</Story>
