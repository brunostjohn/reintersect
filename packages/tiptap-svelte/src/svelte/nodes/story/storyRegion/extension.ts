import { StoryRegion as StoryRegionBase } from "@reintersect/tiptap/isomorphic";
import { createSvelteNode } from "#lib/svelte/index.ts";
import { StoryRegionKeymap } from "./regionKeymap.ts";
import StoryRegionView from "./StoryRegionView.svelte";

export const StoryRegion = createSvelteNode(StoryRegionBase)({
  component: StoryRegionView,
  addOptions() {
    return { ...this.parent?.(), contexts: new Map() };
  },
}).extend({
  addExtensions() {
    return [StoryRegionKeymap];
  },
});
