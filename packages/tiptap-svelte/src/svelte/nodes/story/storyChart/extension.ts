import { StoryChart as StoryChartBase } from "@reintersect/tiptap/isomorphic";
import { createSvelteNode } from "#lib/svelte/index.ts";
import StoryChartView from "./StoryChartView.svelte";

export const StoryChart = createSvelteNode(StoryChartBase)({
  component: StoryChartView,
  addOptions() {
    return { ...this.parent?.(), contexts: new Map() };
  },
});
