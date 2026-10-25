import { Cuid2Schema } from "@reintersect/effect/schema";
import { Schema } from "effect";

export const TranscribeVoiceMemoPayload = Schema.Struct({ memoId: Cuid2Schema });

export type TranscribeVoiceMemoPayload = typeof TranscribeVoiceMemoPayload.Type;

export const RefreshVoiceMemoSummaryPayload = Schema.Struct({ memoId: Cuid2Schema });

export const REFRESH_VOICE_MEMO_SUMMARY_JOB_OPTIONS = {
  attempts: 2,
  backoff: { type: "exponential", delay: 30_000, jitter: 0.2 },
} as const;

export const VoiceMemoTopicsPayload = Schema.Struct({
  teamId: Schema.String,
  memoId: Cuid2Schema,
  transcriptRevision: Schema.Int,
  filingWaits: Schema.optional(Schema.Int.pipe(Schema.nonNegative())),
});

export type VoiceMemoTopicsPayload = typeof VoiceMemoTopicsPayload.Type;

export const VOICE_MEMO_TOPICS_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 2000, jitter: 0.2 },
} as const;

export const VOICE_MEMO_TOPICS_DELAY_MS = 30_000;

export const VOICE_MEMO_FILING_WAIT_MS = 60_000;

export const VOICE_MEMO_FILING_WAITS_MAX = 5;

export const voiceMemoTopicsKey = ({
  memoId,
  transcriptRevision,
  filingWaits = 0,
}: VoiceMemoTopicsPayload) =>
  filingWaits === 0
    ? `${memoId}-${transcriptRevision}`
    : `${memoId}-${transcriptRevision}-filing-${filingWaits}`;
