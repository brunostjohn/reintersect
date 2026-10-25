export {
  REATTRIBUTE_VOICE_SESSION_JOB_OPTIONS,
  reattributeVoiceSessionKey,
} from "#jobDefinitions/reattributeVoiceSession";

export const TRANSCRIBE_VOICE_MEMO_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 5000, jitter: 0.2 },
} as const;

export const transcribeVoiceMemoKey = (memoId: string, attempt: number) =>
  `voice-memo:${memoId}:${attempt}`;
