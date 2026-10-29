import { StoryTitle as StoryTitleBase } from "@reintersect/tiptap/isomorphic";
import { createSvelteNode } from "#lib/svelte/index.ts";
import StoryTitleView from "./StoryTitleView.svelte";
import { StoryTitleField } from "./titleField.ts";
import { StoryTitleKeymap } from "./titleKeymap.ts";

export const StoryTitle = createSvelteNode(StoryTitleBase)({
  component: StoryTitleView,
  addOptions() {
    return { ...this.parent?.(), contexts: new Map() };
  },
}).extend({
  addExtensions() {
    return [StoryTitleKeymap, StoryTitleField];
  },
});
