import type { Option } from "effect";

export type VideoFailureReason = "invalid_input" | "timed_out" | "provider";

export type VideoFailureStage = "upload" | "processing" | "ingest";

export type VideoUploadFailure = "Errored" | "Cancelled" | "TimedOut";

export interface VideoTransitionOutcome {
  readonly fileUploadId: string;
  readonly becameReady: boolean;
  readonly becameErrored: boolean;
  readonly failureReason: Option.Option<VideoFailureReason>;
  readonly transcriptTrackToFetch: Option.Option<string>;
  readonly transcriptBecameFailed: boolean;
}

export interface VideoCorrelationKeys {
  readonly passthrough: string | null;
  readonly muxAssetId: string | null;
  readonly muxUploadId: string | null;
}

export interface CaptureVideoOutcomeOptions {
  readonly stage: VideoFailureStage;
}
