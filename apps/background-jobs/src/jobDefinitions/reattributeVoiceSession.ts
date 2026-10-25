import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ReattributeVoiceSessionPayload = Schema.Struct({
  kind: Schema.Literal("call", "memo"),
  id: Schema.String,
  speakerRevision: Schema.Int,
});

export const REATTRIBUTE_VOICE_SESSION_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 2000, jitter: 0.2 },
} as const;

export const reattributeVoiceSessionKey = ({
  kind,
  id,
  speakerRevision,
}: typeof ReattributeVoiceSessionPayload.Type) => `${kind}:${id}:${speakerRevision}`;

export const ReattributeVoiceSessionDefinition = defineJob({
  id: "reattribute-voice-session",
  payload: ReattributeVoiceSessionPayload,
});
