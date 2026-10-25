import type { VoiceMemoCancelReason, VoiceMemoDurationBucket } from "$lib/analytics/types";
import { analytics } from "$lib/analytics";

const SECOND_MS = 1000;

const MINUTE_MS = 60 * SECOND_MS;

export const voiceMemoDurationBucket = (durationMs: number): VoiceMemoDurationBucket => {
  if (durationMs < 3 * SECOND_MS) return "lt_3s";
  if (durationMs < 10 * SECOND_MS) return "3s_10s";
  if (durationMs < MINUTE_MS) return "10s_1m";
  if (durationMs < 5 * MINUTE_MS) return "1m_5m";

  return "gte_5m";
};

export interface RecordingCancelledOptions {
  readonly durationMs: number;
  readonly reason: VoiceMemoCancelReason;
}

export const captureRecordingCancelled = ({ durationMs, reason }: RecordingCancelledOptions) =>
  analytics.capture("voice_memo_recording_cancelled", {
    duration_bucket: voiceMemoDurationBucket(durationMs),
    reason,
  });
