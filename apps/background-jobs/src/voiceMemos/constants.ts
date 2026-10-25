export const ACTIVITY_FRAME_MS = 80;

export const MIN_SPEAKER_RUN_MS = 600;

export const SEGMENT_SENTENCE_MIN_MS = 12_000;

export const SEGMENT_MAX_MS = 30_000;

export const SEGMENT_PAUSE_MS = 2000;

export const KEYTERMS_MAX = 50;

export const CIRCLE_MEMBERS_MAX = 200;

export const CIRCLE_PERSONS_MAX = 200;

export const AUDIO_URL_TTL_SECONDS = 15 * 60;

export const SPEAKER_CLIPS_MAX = 3;

export const SUMMARY_MIN_DURATION_MS = 4000;

export const SUMMARY_MIN_WORDS = 6;

export const SUMMARY_MAX_OUTPUT_TOKENS = 4000;

export const DEFAULT_VOICE_MEMO_MODEL = "openai/gpt-5.6-luna";

export const EXTERNAL_QUOTE_MAX_CHARS = 400;

export const NAMED_RESOLUTIONS: ReadonlyArray<string> = ["auto", "confirmed", "labeled"];

export const RECOMMITMENT_PHRASES = [
  "i'll",
  "i will",
  "we'll",
  "we will",
  "i'm going to",
  "i am going to",
  "we're going to",
  "we are going to",
  "i can take",
  "leave it with me",
  "i'm on it",
] as const;
