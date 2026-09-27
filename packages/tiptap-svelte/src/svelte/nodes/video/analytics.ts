import type { VideoSurfaceKind } from "./types.ts";

export type VideoPlayStartSource = "controls" | "moment_chip" | "permalink" | "transcript";

export type VideoOutcome =
  | {
      event: "video_played";
      fileUploadId: string;
      surface: VideoSurfaceKind;
      startSource: VideoPlayStartSource;
      durationMs: number | null;
    }
  | {
      event: "video_transcript_opened";
      fileUploadId: string;
      surface: VideoSurfaceKind;
      cueCount: number;
    };
