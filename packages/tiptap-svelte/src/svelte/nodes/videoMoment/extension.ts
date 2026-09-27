import { VideoMoment as VideoMomentBase } from "@reintersect/tiptap/isomorphic";
import { createSvelteNode } from "#lib/svelte/index.ts";
import Component from "./Component.svelte";

export const VideoMoment = createSvelteNode(VideoMomentBase)({
  component: Component,
  addOptions() {
    const parentOptions = this.parent?.();

    return { ...parentOptions, contexts: parentOptions?.contexts ?? new Map() };
  },
});
