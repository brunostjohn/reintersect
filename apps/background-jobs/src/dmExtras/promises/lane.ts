import type { QuietWindowTiming } from "#lib/jobs/quietWindow";
import { Duration } from "effect";

export const CIRCLE_CHAT_PROMISES_JOB = "extract-circle-chat-promises";

export const CIRCLE_CHAT_PROMISES_WINDOW: QuietWindowTiming = {
  quietPeriod: Duration.seconds(1),
  maximumDuration: Duration.seconds(4),
};

export const CIRCLE_CHAT_PROMISES_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 1000, jitter: 0.3 },
} as const;

export const circleChatPromisesWindowKey = (teamId: string) =>
  `${CIRCLE_CHAT_PROMISES_JOB}:${teamId}`;
