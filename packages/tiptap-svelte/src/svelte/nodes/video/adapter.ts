import type { VideoMomentAttrs } from "@reintersect/tiptap/isomorphic";
import type { VideoMarker } from "@reintersect/ui/video-player";
import type { FromAdapter, ReactiveQuery } from "#svelte/adapters/reactiveQuery.ts";
import type { VideoOutcome } from "./analytics.ts";
import type {
  FromRefreshableAdapter,
  RefreshableQuery,
  VideoAssetArgs,
  VideoAssetData,
  VideoMomentReactionsArgs,
  VideoPlayback,
  VideoPlaybackArgs,
  VideoTranscript,
  VideoTranscriptArgs,
} from "./types.ts";
import { getContext, setContext } from "svelte";
import { settledQuery } from "#svelte/adapters/reactiveQuery.ts";

export type VideoMomentOpenResult = "navigated" | "unavailable";

export interface VideoAdapter {
  readonly useAsset: FromAdapter<VideoAssetData, VideoAssetArgs>;
  readonly usePlayback: FromRefreshableAdapter<VideoPlayback, VideoPlaybackArgs>;
  readonly useTranscript?: FromRefreshableAdapter<VideoTranscript, VideoTranscriptArgs>;
  readonly useMomentReactions?: FromAdapter<ReadonlyArray<VideoMarker>, VideoMomentReactionsArgs>;
  readonly posterSources: (fileUploadId: string) => ReadonlyArray<string>;
  readonly openMoment: (moment: VideoMomentAttrs) => Promise<VideoMomentOpenResult>;
  readonly onOutcome: (outcome: VideoOutcome) => void;
}

const VIDEO_ADAPTER_KEY: unique symbol = Symbol.for("@reintersect/tiptap/video-adapter");

export const setVideoAdapter = (adapter: VideoAdapter) => setContext(VIDEO_ADAPTER_KEY, adapter);

export const useVideoAdapter = () => getContext<VideoAdapter | undefined>(VIDEO_ADAPTER_KEY);

export const refreshableQuery = <T>(
  query: ReactiveQuery<T>,
  refresh: () => void,
): RefreshableQuery<T> => ({
  get current() {
    return query.current;
  },
  get status() {
    return query.status;
  },
  get stale() {
    return query.stale;
  },
  get error() {
    return query.error;
  },
  get details() {
    return query.details;
  },
  refresh,
});

export const NO_VIDEO_DATA: RefreshableQuery<never> = refreshableQuery(
  settledQuery<never>(undefined),
  () => undefined,
);
