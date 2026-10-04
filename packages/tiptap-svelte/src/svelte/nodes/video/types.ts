import type { VideoCue, VideoTokens } from "@reintersect/ui/video-player";
import type { ReactiveQuery } from "#svelte/adapters/reactiveQuery.ts";
import type { VideoPlayStartSource } from "./analytics.ts";
import type { VideoPlayerController } from "./playerController.svelte.ts";

export type VideoSurfaceKind = "post" | "reply" | "agent_chat" | "other";

export type VideoPlaybackStatus = "uploading" | "preparing" | "ready" | "errored";

export type VideoTranscriptStatus = "None" | "Pending" | "Ready" | "Failed";

export interface VideoPlayback {
  status: VideoPlaybackStatus;
  playbackId: string | null;
  tokens: VideoTokens | null;
  expiresAt: number | null;
  durationMs: number | null;
  aspectRatio: string | null;
}

export interface VideoTranscript {
  transcriptStatus: VideoTranscriptStatus;
  cues: ReadonlyArray<VideoCue>;
}

export interface VideoAssetData {
  readonly status: VideoPlaybackStatus;
  readonly playbackId: string | null;
  readonly aspectRatio: string | null;
  readonly durationMs: number | null;
  readonly transcriptStatus: VideoTranscriptStatus;
  readonly posterUrl: string | null;
  readonly blurhash: string | null;
}

export interface VideoAssetArgs {
  readonly fileUploadId: string;
  readonly title: string;
}

export interface VideoPlaybackArgs {
  readonly fileUploadId: string;
  readonly enabled: boolean;
}

export interface VideoTranscriptArgs {
  readonly fileUploadId: string;
  readonly enabled: boolean;
}

export interface VideoMomentReactionsArgs {
  readonly fileUploadId: string;
}

export interface RefreshableQuery<T> extends ReactiveQuery<T> {
  readonly refresh: () => void;
}

export type FromRefreshableAdapter<T, Args> = (args: () => Args) => RefreshableQuery<T>;

export interface VideoMomentQuote {
  assetId: string;
  timeMs: number;
  label: string;
  text: string;
}

export interface VideoPlayerRegistration {
  controller: VideoPlayerController;
  root: HTMLElement;
}

export interface VideoRegistrySeekOptions {
  play?: boolean;
  source: VideoPlayStartSource;
}

export interface VideoPlayerHandle extends VideoPlayerRegistration {
  lastInteractedAt: number;
}
