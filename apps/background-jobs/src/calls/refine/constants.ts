import { Duration } from "effect";

export const REFINE_BUCKET = "aphrodite";

export const REFINE_AUDIO_URL_TTL_SECONDS = 15 * 60;

export const REFINE_TRACK_MAX_MS = Duration.toMillis(Duration.hours(3));

export const REFINE_SPEAKER_CLIPS_MAX = 3;

export const REFINE_CALL_SPEAKERS_JOB_OPTIONS = {
  attempts: 2,
  backoff: { type: "exponential", delay: 30_000, jitter: 0.2 },
} as const;

export const VOICES_NUDGE_DELAY = Duration.hours(2);

export const VOICE_GENERATION_SIZE = 8;

export const UNLABELED_VOICE_RESOLUTIONS = ["pending", "unknown"] as const;

interface RefineWavKeyOptions {
  readonly callId: string;
  readonly trackSid: string;
}

export const refineWavKey = ({ callId, trackSid }: RefineWavKeyOptions) =>
  `voice/refine/${callId}/${trackSid}.wav`;

export const refineCallSpeakersKey = (callId: string, processingAttempt: number) =>
  `refine:${callId}:${processingAttempt}`;

export const voicesNudgeKey = (callId: string) => `${callId}:voices-unlabeled`;
