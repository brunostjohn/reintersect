<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { Array } from "effect";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import StoryAffordancesHarness from "#svelte/nodes/story/StoryAffordancesHarness.svelte";
  import StoryChartNode from "./StoryChartNode.svelte";
  import {
    STORY_CHART_BAR,
    STORY_CHART_DONUT,
    STORY_CHART_EMPTY,
    STORY_CHART_EVERY_KIND,
    STORY_CHART_LINE,
    STORY_CHART_MALFORMED,
    STORY_CHART_NO_VALUES,
    STORY_CHART_PRIVATE,
  } from "./storyChartFixtures.ts";

  const { Story } = defineMeta({
    title: "Tiptap/Nodes/Story/Chart",
    component: StoryChartNode,
  });

  const liveEditorReady = (canvasElement: HTMLElement) =>
    waitFor(() =>
      expect(canvasElement.querySelector(".ProseMirror[contenteditable]")).not.toBeNull(),
    );

  const chartsShown = (canvasElement: HTMLElement) =>
    canvasElement.querySelectorAll("[data-story-chart]").length;

  const sameHeights = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await liveEditorReady(canvasElement);
    await waitFor(() => {
      const heights = Array.map(
        Array.fromIterable(canvasElement.querySelectorAll("[data-story-chart]")),
        (chart) => Math.round(chart.getBoundingClientRect().height),
      );

      expect(heights).toHaveLength(2);
      expect(heights[0]).toBeGreaterThan(0);
      expect(heights[1]).toBe(heights[0]);
    });
  };

  const rendersNothing = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await liveEditorReady(canvasElement);
    await expect(chartsShown(canvasElement)).toBe(0);
  };

  const keepsOnlyTheValidChart = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await liveEditorReady(canvasElement);
    await waitFor(() => expect(chartsShown(canvasElement)).toBe(2));
    await expect(canvasElement.querySelectorAll("[data-story-chart-citations]")).toHaveLength(0);
  };

  const opensCitations = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);

    await liveEditorReady(canvasElement);
    await userEvent.click(canvas.getAllByRole("button", { name: "3 citations" })[0]);
    await waitFor(() =>
      expect(
        within(document.body).getByText("3 citations", { selector: "span.font-medium" }),
      ).toBeVisible(),
    );
  };
</script>

<Story name="Bar" play={sameHeights}>
  <StoryAffordancesHarness content={STORY_CHART_BAR} citations />
</Story>

<Story name="Line">
  <StoryAffordancesHarness content={STORY_CHART_LINE} citations />
</Story>

<Story name="Donut">
  <StoryAffordancesHarness content={STORY_CHART_DONUT} citations />
</Story>

<Story name="Citations open" play={opensCitations}>
  <StoryAffordancesHarness content={STORY_CHART_BAR} citations />
</Story>

<Story name="No values yet">
  <StoryAffordancesHarness content={STORY_CHART_NO_VALUES} citations />
</Story>

<Story name="Empty chart" play={rendersNothing}>
  <StoryAffordancesHarness content={STORY_CHART_EMPTY} citations />
</Story>

<Story name="Malformed" play={keepsOnlyTheValidChart}>
  <StoryAffordancesHarness content={STORY_CHART_MALFORMED} citations />
</Story>

<Story name="In a private section">
  <StoryAffordancesHarness content={STORY_CHART_PRIVATE} citations />
</Story>

<Story name="Narrow">
  <div class="max-w-[22rem]">
    <StoryAffordancesHarness content={STORY_CHART_EVERY_KIND} citations />
  </div>
</Story>

<Story name="Without a citation adapter">
  <StoryAffordancesHarness content={STORY_CHART_BAR} />
</Story>

<Story name="Light mode" parameters={{ darkMode: { current: "light" } }}>
  <StoryAffordancesHarness content={STORY_CHART_EVERY_KIND} citations />
</Story>
