import type { VoiceSession } from "@reintersect/zero/mutations";
import {
  BackgroundJobs,
  REATTRIBUTE_VOICE_SESSION_JOB_OPTIONS,
  reattributeVoiceSessionKey,
} from "@reintersect/background-jobs";
import { Effect } from "effect";

export const VOICE_IDENTITY_RETRY = {
  attempts: 5,
  backoff: { type: "exponential", delay: 2000, jitter: 0.2 },
} as const;

export const scheduleReattribution = Effect.fn("voice.scheduleReattribution")(function* ({
  kind,
  id,
  speakerRevision,
}: Pick<VoiceSession, "kind" | "id" | "speakerRevision">) {
  const schedule = yield* BackgroundJobs;

  const payload = { kind, id, speakerRevision };

  yield* schedule("reattribute-voice-session", {
    payload,
    idempotencyKey: reattributeVoiceSessionKey(payload),
    ...REATTRIBUTE_VOICE_SESSION_JOB_OPTIONS,
  });
});

interface ScheduleForgetVoiceOptions {
  readonly personId: string;
  readonly requestedByMemberId: string;
  readonly scope: "self" | "other";
  readonly requestId: string;
}

export const scheduleForgetVoice = Effect.fn("voice.scheduleForgetVoice")(function* ({
  requestId,
  ...payload
}: ScheduleForgetVoiceOptions) {
  const schedule = yield* BackgroundJobs;

  yield* schedule("forget-voice", {
    payload,
    idempotencyKey: `forget:${payload.personId}:${requestId}`,
    ...VOICE_IDENTITY_RETRY,
  });
});
