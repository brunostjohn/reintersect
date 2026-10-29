import { StoryLive as StoryLiveBase } from "@reintersect/tiptap/isomorphic";
import { createSvelteNode } from "#lib/svelte/index.ts";
import StoryLiveView from "./StoryLiveView.svelte";

export const StoryLive = createSvelteNode(StoryLiveBase)({
  component: StoryLiveView,
  addOptions() {
    return { ...this.parent?.(), contexts: new Map() };
  },
});
