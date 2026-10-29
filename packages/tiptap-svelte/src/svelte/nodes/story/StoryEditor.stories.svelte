<script module lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { Array } from "effect";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import { STORY_CHART_BAR } from "#svelte/nodes/story/storyChart/storyChartFixtures.ts";
  import StoryEditorHarness from "./StoryEditorHarness.svelte";
  import {
    BOTTOM_TEXT_STORY,
    EDITOR_STORY,
    EMPTY_EDITOR_STORY,
    UNSET_EMOJI_STORY,
  } from "./storiesFixtures.ts";

  const { Story } = defineMeta({
    title: "Tiptap/Nodes/Story/Story editor",
    component: StoryEditorHarness,
  });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const blocksOf = (story: JSONContent) => story.content ?? [];

  const TRAILING_EMPTY_STORY: JSONContent = {
    ...BOTTOM_TEXT_STORY,
    content: [
      ...Array.take(blocksOf(BOTTOM_TEXT_STORY), 3),
      { type: "paragraph" },
      ...Array.drop(blocksOf(BOTTOM_TEXT_STORY), 3),
    ],
  };

  const CHART_END_STORY: JSONContent = {
    ...STORY_CHART_BAR,
    content: Array.dropRight(blocksOf(STORY_CHART_BAR), 1),
  };

  const HINT = m.editor_stories_body_placeholder();

  const liveEditorReady = (canvasElement: HTMLElement) =>
    waitFor(() =>
      expect(canvasElement.querySelector(".ProseMirror[contenteditable='true']")).not.toBeNull(),
    );

  const endsOf = (canvasElement: HTMLElement) =>
    Array.fromIterable(canvasElement.querySelectorAll<HTMLElement>("[data-story-end]"));

  const invitesWriting = async ({ canvasElement }: PlayContext) => {
    await liveEditorReady(canvasElement);
    await expect(within(canvasElement).getAllByText(HINT)).toHaveLength(2);
    await expect(Array.map(endsOf(canvasElement), (end) => end.dataset.storyEnd)).toEqual([
      "empty",
      "empty",
    ]);
  };

  const hintsOnTheEmptyLine = async ({ canvasElement }: PlayContext) => {
    await liveEditorReady(canvasElement);
    await expect(
      canvasElement.querySelector(`.ProseMirror p.is-empty[data-placeholder="${HINT}"]`),
    ).not.toBeNull();
    await expect(within(canvasElement).queryByText(HINT)).toBeNull();
    await expect(Array.map(endsOf(canvasElement), (end) => end.dataset.storyEnd)).toEqual([
      "written",
      "written",
    ]);

    await userEvent.click(
      canvasElement.querySelector('[data-story-harness="live"] [data-story-end]') ?? canvasElement,
    );
    await waitFor(() =>
      expect(canvasElement.querySelector(".ProseMirror")?.contains(document.activeElement)).toBe(
        true,
      ),
    );

    const hints = canvasElement.querySelectorAll<HTMLElement>(".ProseMirror [data-placeholder]");

    await expect(hints).toHaveLength(1);
    await expect(hints.item(0).dataset.placeholder).toBe(HINT);
  };

  const opensALineBelowTheChart = async ({ canvasElement }: PlayContext) => {
    await liveEditorReady(canvasElement);
    await expect(canvasElement.querySelector(".ProseMirror p.is-empty")).toBeNull();

    const [end] = endsOf(canvasElement);

    await expect(end?.dataset.storyEnd).toBe("written");
    await userEvent.click(end ?? canvasElement);
    await waitFor(() =>
      expect(canvasElement.querySelector(".ProseMirror p.is-empty")).not.toBeNull(),
    );
  };
</script>

<Story name="Title field" args={{ content: EDITOR_STORY, action: "selectBody" }} />

<Story name="First paint matches the editor" args={{ content: EDITOR_STORY, mode: "both" }} />

<Story
  name="Empty story"
  args={{ content: EMPTY_EDITOR_STORY, mode: "both" }}
  play={invitesWriting}
/>

<Story
  name="Trailing empty line"
  args={{ content: TRAILING_EMPTY_STORY, mode: "both" }}
  play={hintsOnTheEmptyLine}
/>

<Story name="Ends in a chart" args={{ content: CHART_END_STORY }} play={opensALineBelowTheChart} />

<Story name="Emoji not set yet" args={{ content: UNSET_EMOJI_STORY }} />

<Story name="Gated sentence and section" args={{ content: EDITOR_STORY }} />

<Story name="Gated, read only" args={{ content: EDITOR_STORY, editable: false }} />

<Story
  name="Slash menu at the bottom"
  args={{ content: BOTTOM_TEXT_STORY, action: "slashAtEnd" }}
/>

<Story
  name="Light mode"
  args={{ content: EDITOR_STORY, mode: "both" }}
  parameters={{ darkMode: { current: "light" } }}
/>
