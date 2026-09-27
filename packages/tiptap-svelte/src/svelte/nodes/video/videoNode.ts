import { Video as VideoBase } from "@reintersect/tiptap/isomorphic";
import { SvelteNodeViewRenderer } from "#lib/svelte/index.ts";
import VideoNodeView from "#svelte/nodes/video/components/VideoNodeView.svelte";

const PLAYER_TARGET_SELECTOR = "media-controller, button, [data-video-player]";

const isInsidePlayer = (target: EventTarget | null) =>
  target instanceof Element && target.closest(PLAYER_TARGET_SELECTOR) !== null;

const isDragOrDrop = (event: Event) => event.type.startsWith("drag") || event.type === "drop";

export const Video = VideoBase().baseNodeCreate({
  addOptions() {
    return { contexts: new Map() };
  },
  addNodeView() {
    return SvelteNodeViewRenderer(VideoNodeView, this.options.contexts, {
      stopEvent: ({ event }) => !isDragOrDrop(event) && isInsidePlayer(event.target),
    });
  },
});
