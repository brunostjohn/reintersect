import type { VideoPlaceholderOptions as BaseVideoPlaceholderOptions } from "@reintersect/tiptap/isomorphic";
import type { Contexts } from "#lib/svelte/index.ts";
import { VideoPlaceholder as VideoPlaceholderBase } from "@reintersect/tiptap/isomorphic";
import { SvelteNodeViewRenderer } from "#lib/svelte/index.ts";
import VideoPlaceholderNodeView from "#svelte/nodes/video/components/VideoPlaceholderNodeView.svelte";

export interface VideoPlaceholderOptions extends BaseVideoPlaceholderOptions {
  contexts: Contexts;
}

const isNodeViewControl = (event: Event) =>
  event.target instanceof Element && event.target.closest("button") !== null;

export const VideoPlaceholder = VideoPlaceholderBase.extend<VideoPlaceholderOptions>({
  addOptions() {
    const parent = this.parent?.();

    return {
      ...parent,
      HTMLAttributes: parent?.HTMLAttributes ?? {},
      contexts: new Map(),
    };
  },
  addNodeView() {
    return SvelteNodeViewRenderer(VideoPlaceholderNodeView, this.options.contexts, {
      stopEvent: ({ event }) => isNodeViewControl(event),
    });
  },
});
