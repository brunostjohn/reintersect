import type { VideoMomentSearch } from "@reintersect/effect/schema/videoMoments";
import { useVideoPlayerRegistry } from "@reintersect/tiptap-svelte/adapters";
import { untrack } from "svelte";

export interface ViewerVideoMomentOptions {
  readonly moment: () => VideoMomentSearch | null;
  readonly onSeek: () => (() => void) | undefined;
}

export const seekViewerVideoMoment = ({ moment, onSeek }: ViewerVideoMomentOptions) => {
  const players = useVideoPlayerRegistry();

  $effect(() => {
    const next = moment();
    if (players === undefined || next === null) return;

    untrack(() => {
      players.requestSeek(next.fileUploadId, next.timeMs);
      onSeek()?.();
    });
  });
};
