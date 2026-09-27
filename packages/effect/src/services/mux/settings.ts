import type { Mux } from "@mux/mux-node";
import { Duration, Schedule } from "effect";
import { MuxError } from "./errors";

export const DIRECT_UPLOAD_TIMEOUT_SECONDS = 86_400;

export const MUX_PLAYBACK_TOKEN_TTL = Duration.hours(12);

export const MUX_READ_RETRY = Schedule.exponential("1 second").pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(2)),
);

export const isRetryableMuxError = (error: unknown) => error instanceof MuxError && error.retryable;

interface NewAssetSettingsOptions {
  readonly passthrough: string;
  readonly title: string;
}

export const newAssetSettings = ({ passthrough, title }: NewAssetSettingsOptions) =>
  ({
    playback_policies: ["signed"],
    video_quality: "basic",
    max_resolution_tier: "1080p",
    normalize_audio: true,
    static_renditions: [{ resolution: "highest" }],
    inputs: [{ generated_subtitles: [{ language_code: "auto", name: "Auto" }] }],
    passthrough,
    meta: { title },
  }) satisfies Mux.Video.AssetOptions;
