import type { QuietWindowTiming } from "#lib/jobs/quietWindow";
import { Duration, Schema } from "effect";

export const RUN_STEER_JOB = "circle-run-steer";

export const RUN_STEER_MAX_MESSAGES = 5;

export const RUN_STEER_WINDOW: QuietWindowTiming = {
  quietPeriod: Duration.seconds(3),
  maximumDuration: Duration.seconds(10),
  maximumCount: RUN_STEER_MAX_MESSAGES,
};

export const RUN_STEER_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 2000, jitter: 0.3 },
} as const;

export const CircleRunSteerPayload = Schema.Struct({
  runId: Schema.String,
  deadlineAt: Schema.Number,
});

export type CircleRunSteerPayload = typeof CircleRunSteerPayload.Type;

export const runSteerWindowKey = (runId: string) => `${RUN_STEER_JOB}:${runId}`;

export const runSteerRequestKey = ({ runId, deadlineAt }: CircleRunSteerPayload) =>
  `${RUN_STEER_JOB}-${runId}-${deadlineAt}`;

export const runSteerRequestPrefix = (runId: string) => `${RUN_STEER_JOB}-${runId}-`;
