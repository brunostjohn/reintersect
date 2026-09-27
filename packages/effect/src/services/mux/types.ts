export type { MuxTranscriptCue } from "./vtt";

export type MuxDirectUploadStatus =
  | "waiting"
  | "asset_created"
  | "errored"
  | "cancelled"
  | "timed_out";

export interface MuxDirectUpload {
  readonly id: string;
  readonly status: MuxDirectUploadStatus;
  readonly assetId: string | null;
  readonly passthrough: string | null;
}

export interface MuxDirectUploadCreated {
  readonly id: string;
  readonly url: string;
}

export type MuxTrackType = "video" | "audio" | "text";

export type MuxTrackStatus = "preparing" | "ready" | "errored" | "deleted";

export interface MuxTrack {
  readonly id: string;
  readonly type: MuxTrackType;
  readonly textSource: string | null;
  readonly status: MuxTrackStatus;
  readonly languageCode: string | null;
}

export type MuxAssetStatus = "preparing" | "ready" | "errored";

export type MuxStaticRenditionStatus = "pending" | "ready" | "skipped" | "errored";

export interface MuxAsset {
  readonly id: string;
  readonly status: MuxAssetStatus;
  readonly passthrough: string | null;
  readonly uploadId: string | null;
  readonly signedPlaybackId: string | null;
  readonly durationMs: number | null;
  readonly aspectRatio: string | null;
  readonly resolutionTier: string | null;
  readonly errorType: string | null;
  readonly tracks: ReadonlyArray<MuxTrack>;
  readonly staticRenditionStatus: MuxStaticRenditionStatus;
}

export interface MuxPlaybackTokens {
  readonly playback: string;
  readonly thumbnail: string;
  readonly storyboard: string;
  readonly expiresAtMs: number;
}

export interface CreateDirectUploadOptions {
  readonly passthrough: string;
  readonly corsOrigin: string;
  readonly title: string;
}

export interface CreateAssetFromUrlOptions {
  readonly url: string;
  readonly passthrough: string;
  readonly title: string;
}

export interface SignedThumbnailOptions {
  readonly playbackId: string;
  readonly timeSeconds: number;
  readonly width: 160 | 320 | 640 | 1920;
  readonly format: "jpg" | "webp";
}

export interface FetchTextTrackOptions {
  readonly playbackId: string;
  readonly trackId: string;
}
