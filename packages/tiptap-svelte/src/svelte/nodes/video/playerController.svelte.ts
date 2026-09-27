import type { VideoSeekOptions } from "@reintersect/ui/video-player";
import type { VideoPlayStartSource } from "./analytics.ts";
import { VideoController } from "@reintersect/ui/video-player";

const RECENT_SEEK_WINDOW_MS = 2000;

interface RecordedSeek {
  source: VideoPlayStartSource;
  at: number;
}

export class VideoPlayerController extends VideoController {
  #lastSeek: RecordedSeek | null = null;
  #permalink = false;

  get media() {
    const { root } = this;

    return root instanceof HTMLVideoElement ? root : null;
  }

  seekFrom = (source: VideoPlayStartSource | null, ms: number, options?: VideoSeekOptions) => {
    if (source === "permalink") this.#permalink = true;
    if (source !== null) this.#lastSeek = { source, at: Date.now() };

    this.seekTo(ms, options);
  };

  startSource = (now: number) => {
    const seek = this.#lastSeek;

    if (seek && seek.source !== "permalink" && now - seek.at <= RECENT_SEEK_WINDOW_MS) {
      return seek.source;
    }

    return this.#permalink ? "permalink" : "controls";
  };
}
