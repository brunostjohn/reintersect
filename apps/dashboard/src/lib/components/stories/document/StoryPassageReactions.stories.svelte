<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, waitFor, within } from "storybook/test";
  import StoryDocumentPlayground from "./StoryDocumentPlayground.svelte";
  import StoryDocumentProviders from "./StoryDocumentProviders.svelte";
  import StoryPassageReactions from "./StoryPassageReactions.svelte";
  import {
    ORPHANED_PASSAGE_REACTIONS,
    PASSAGE_REACTIONS,
    RUN_DOCUMENT,
  } from "./storyDocumentFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Stories/Document/Passage reactions",
    component: StoryPassageReactions,
    parameters: { layout: "fullscreen" },
  });

  const LIGHT = { darkMode: { current: "light" } };

  const highlighted = (canvasElement: HTMLElement) =>
    canvasElement.querySelectorAll(".rei-passage-anchor").length;

  const markers = (canvasElement: HTMLElement) =>
    canvasElement.querySelectorAll("[data-active]").length;
</script>

<Story
  name="Live editor"
  play={async ({ canvasElement }) => {
    await waitFor(() => expect(highlighted(canvasElement)).toBeGreaterThan(0));
    await expect(within(canvasElement).getByTestId("story-orphaned-passages")).toHaveTextContent(
      "0",
    );
  }}
>
  <StoryDocumentProviders reactions={PASSAGE_REACTIONS}>
    <StoryDocumentPlayground content={RUN_DOCUMENT} />
  </StoryDocumentProviders>
</Story>

<Story
  name="Orphaned passage goes to the story row"
  play={async ({ canvasElement }) => {
    await waitFor(() =>
      expect(within(canvasElement).getByTestId("story-orphaned-passages")).toHaveTextContent("1"),
    );
  }}
>
  <StoryDocumentProviders reactions={ORPHANED_PASSAGE_REACTIONS}>
    <StoryDocumentPlayground content={RUN_DOCUMENT} />
  </StoryDocumentProviders>
</Story>

<Story
  name="No passage reactions"
  play={async ({ canvasElement }) => {
    await expect(highlighted(canvasElement)).toBe(0);
  }}
>
  <StoryDocumentProviders>
    <StoryDocumentPlayground content={RUN_DOCUMENT} />
  </StoryDocumentProviders>
</Story>

<Story name="Live editor, light" parameters={LIGHT}>
  <StoryDocumentProviders reactions={PASSAGE_REACTIONS}>
    <StoryDocumentPlayground content={RUN_DOCUMENT} />
  </StoryDocumentProviders>
</Story>

<Story
  name="Static first paint"
  play={async ({ canvasElement }) => {
    await waitFor(() => expect(markers(canvasElement)).toBe(2));
    await expect(highlighted(canvasElement)).toBe(0);
    await expect(within(canvasElement).getByTestId("story-orphaned-passages")).toHaveTextContent(
      "0",
    );
  }}
>
  <StoryDocumentProviders reactions={PASSAGE_REACTIONS}>
    <StoryDocumentPlayground content={RUN_DOCUMENT} mode="static" />
  </StoryDocumentProviders>
</Story>

<Story
  name="Static first paint, orphaned passage"
  play={async ({ canvasElement }) => {
    await waitFor(() =>
      expect(within(canvasElement).getByTestId("story-orphaned-passages")).toHaveTextContent("1"),
    );
  }}
>
  <StoryDocumentProviders reactions={ORPHANED_PASSAGE_REACTIONS}>
    <StoryDocumentPlayground content={RUN_DOCUMENT} mode="static" />
  </StoryDocumentProviders>
</Story>

<Story name="Static first paint, light" parameters={LIGHT}>
  <StoryDocumentProviders reactions={PASSAGE_REACTIONS}>
    <StoryDocumentPlayground content={RUN_DOCUMENT} mode="static" />
  </StoryDocumentProviders>
</Story>
