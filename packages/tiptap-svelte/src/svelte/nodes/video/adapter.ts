import type { VideoMomentAttrs } from "@reintersect/tiptap/isomorphic";
import type { CreateQueryOptions } from "@tanstack/svelte-query";
import type { VideoOutcome } from "./analytics.ts";
import type { VideoPlayback, VideoTranscript } from "./types.ts";
import { getContext, setContext } from "svelte";

export type VideoMomentOpenResult = "navigated" | "unavailable";

export interface VideoAdapter {
  playbackQueryOptions: (fileUploadId: string) => CreateQueryOptions<VideoPlayback, Error>;
  transcriptQueryOptions: (fileUploadId: string) => CreateQueryOptions<VideoTranscript, Error>;
  imageResolver: (image?: string | null) => string | undefined;
  openMoment: (moment: VideoMomentAttrs) => Promise<VideoMomentOpenResult>;
  onOutcome: (outcome: VideoOutcome) => void;
}

const VIDEO_ADAPTER_KEY: unique symbol = Symbol.for("@reintersect/tiptap/video-adapter");

export const setVideoAdapter = (adapter: VideoAdapter) => setContext(VIDEO_ADAPTER_KEY, adapter);

export const useVideoAdapter = () => getContext<VideoAdapter | undefined>(VIDEO_ADAPTER_KEY);
