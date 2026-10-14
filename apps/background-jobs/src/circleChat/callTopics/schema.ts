import { Schema } from "effect";

export const CallTopicsPayload = Schema.Struct({
  teamId: Schema.String,
  callId: Schema.String,
  transcriptVersion: Schema.Int,
});

export type CallTopicsPayload = typeof CallTopicsPayload.Type;

export const CALL_TOPICS_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 2000, jitter: 0.2 },
} as const;

export const callTopicsKey = ({ callId, transcriptVersion }: CallTopicsPayload) =>
  `${callId}-${transcriptVersion}`;
