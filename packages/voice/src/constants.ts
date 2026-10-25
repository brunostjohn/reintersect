import type { MatchDecision, VoiceCaps, VoiceThresholds } from "./types.ts";

export const EMBEDDING_DIMS = 256;

export const VOICE_THRESHOLDS = {
  memo: { accept: 0.62, suggest: 0.52, margin: 0.05 },
  live: { accept: 0.6, suggest: 0.5, margin: 0.05 },
  refine: { accept: 0.6, suggest: 0.5, margin: 0.05 },
  mergeSuggest: { accept: 0.62, suggest: 0.52, margin: 0.05 },
} satisfies VoiceThresholds;

export const NO_MATCH_SCORE = -1;

export const UNKNOWN_DECISION: MatchDecision = { kind: "unknown", bestScore: NO_MATCH_SCORE };

export const LOCK_AFTER = 2;

export const VOICE_CAPS = { total: 24, perChannel: 10 } satisfies VoiceCaps;

export const MIN_CLEAN_SPEECH_MS = 3000;

export const PURITY_MIN = 0.55;

export const DIVERSITY_MAX = 0.92;

export const DEDUPE_TOLERANCE_MS = 1500;

export const ECHO_MIN_OVERLAP = 0.5;

export const TOP_SAMPLE_COUNT = 3;

export const SPEAKER_INHERIT_GAP_MS = 600;

export const QUOTE_MIN_WORDS = 8;

export const QUOTE_FALLBACK_MIN_WORDS = 3;

export const QUOTE_MAX_WORDS = 60;

export const QUOTE_MAX_FILLER = 0.35;

export const QUOTE_MIN_GAP_MS = 30_000;

export const QUOTE_COUNT = 3;

export const CLIP_MIN_MS = 3000;

export const CLIP_MAX_MS = 10_000;

export const MEMO_MAX_MS = 900_000;
