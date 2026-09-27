import type {
  VideoAssetStatus,
  VideoStaticRenditionStatus,
} from "@reintersect/database/generatedClient";
import type { VideoDurationBucket } from "#services/analytics/types";
import type { MuxAsset, MuxAssetStatus, MuxStaticRenditionStatus } from "#services/mux/index";
import type { VideoFailureReason } from "./types";
import { Array, Match, Option, pipe } from "effect";

const ASSET_STATUS = {
  preparing: "Preparing",
  ready: "Ready",
  errored: "Errored",
} as const satisfies Record<MuxAssetStatus, VideoAssetStatus>;

const STATIC_RENDITION_STATUS = {
  pending: "Pending",
  ready: "Ready",
  skipped: "Skipped",
  errored: "Errored",
} as const satisfies Record<MuxStaticRenditionStatus, VideoStaticRenditionStatus>;

const ERROR_MESSAGES: Readonly<Record<string, string>> = {
  invalid_input: "This video format isn't supported",
};

const PROCESSING_FAILED_MESSAGE = "Mux couldn't process this video";

const DURATION_BUCKETS: ReadonlyArray<readonly [number, VideoDurationBucket]> = [
  [30_000, "lt_30s"],
  [120_000, "30s_2m"],
  [600_000, "2m_10m"],
  [1_800_000, "10m_30m"],
];

const ASPECT_RATIO_PATTERN = /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/;

export const assetSnapshotPatch = (asset: MuxAsset) => ({
  status: ASSET_STATUS[asset.status],
  playbackId: asset.signedPlaybackId,
  durationMs: asset.durationMs,
  aspectRatio: asset.aspectRatio,
  resolutionTier: asset.resolutionTier,
  staticRenditionStatus: STATIC_RENDITION_STATUS[asset.staticRenditionStatus],
});

export const errorMessageFor = (errorType: string | null) =>
  pipe(
    Option.fromNullable(errorType),
    Option.flatMap((type) => Option.fromNullable(ERROR_MESSAGES[type])),
    Option.getOrElse(() => PROCESSING_FAILED_MESSAGE),
  );

export const failureReasonFor = (errorType: string | null): VideoFailureReason =>
  errorType === "invalid_input" ? "invalid_input" : "provider";

export const generatedTranscriptTrack = (asset: MuxAsset) =>
  Array.findFirst(
    asset.tracks,
    (track) => track.type === "text" && track.textSource === "generated_vod",
  );

export const durationBucket = (durationMs: number) =>
  pipe(
    DURATION_BUCKETS,
    Array.findFirst(([upperMs]) => durationMs < upperMs),
    Option.map(([, bucket]) => bucket),
    Option.getOrElse(() => "gte_30m" as const),
  );

export const orientationFor = (aspectRatio: string | null) =>
  pipe(
    Option.fromNullable(aspectRatio),
    Option.flatMap((ratio) => Option.fromNullable(ASPECT_RATIO_PATTERN.exec(ratio.trim()))),
    Option.map(([, width, height]) => Number(width) - Number(height)),
    Option.match({
      onNone: () => "landscape" as const,
      onSome: (difference) =>
        Match.value(Math.sign(difference)).pipe(
          Match.when(1, () => "landscape" as const),
          Match.when(-1, () => "portrait" as const),
          Match.orElse(() => "square" as const),
        ),
    }),
  );
