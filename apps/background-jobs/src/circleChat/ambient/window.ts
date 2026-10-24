import type { QuietWindowTiming } from "#lib/jobs/quietWindow";
import { Duration, Schema } from "effect";

export const AMBIENT_JOB = "circle-agent-ambient";

export const AMBIENT_WINDOW_MAX_MESSAGES = 20;

export const AMBIENT_WINDOW: QuietWindowTiming = {
  quietPeriod: Duration.seconds(30),
  maximumDuration: Duration.seconds(120),
  maximumCount: AMBIENT_WINDOW_MAX_MESSAGES,
};

export const AMBIENT_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 2000, jitter: 0.3 },
} as const;

export const CircleAgentAmbientPayload = Schema.Struct({
  teamId: Schema.String,
  deadlineAt: Schema.Number,
});

export const ambientWindowKey = (teamId: string) => `${AMBIENT_JOB}:${teamId}`;

export const ambientRequestKey = ({ teamId, deadlineAt }: typeof CircleAgentAmbientPayload.Type) =>
  `${AMBIENT_JOB}-${teamId}-${deadlineAt}`;
