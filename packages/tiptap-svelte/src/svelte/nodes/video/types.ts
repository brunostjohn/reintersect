import type { VideoCue, VideoTokens } from "@reintersect/ui/video-player";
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
