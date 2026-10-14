import type { QuietWindowTiming } from "#lib/jobs/quietWindow";
import { Duration } from "effect";

export const DM_STRUCTURE_JOB = "structure-dm-pair";

export const CALL_PROMISES_JOB = "extract-call-promises";

export const DM_EXTRAS_SWEEP_JOB = "sweep-dm-extras";

export const DM_PAIR_MEMORY_JOB = "extract-dm-pair-memory";

export const DM_AGENT_TURN_JOB = "dm-agent-turn";

export const PROMISE_CHECK_JOB = "check-promise";

export const DM_EXTRAS_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 2000, jitter: 0.3 },
} as const;

export const DM_EXTRAS_NOTIFY_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 1000, jitter: 0.2 },
} as const;

export const DM_STRUCTURE_WINDOW: QuietWindowTiming = {
  quietPeriod: Duration.seconds(20),
  maximumDuration: Duration.minutes(2),
};

export const DM_PAIR_MEMORY_WINDOW: QuietWindowTiming = {
  quietPeriod: Duration.minutes(30),
  maximumDuration: Duration.hours(6),
};

export const DM_STRUCTURE_WINDOW_MESSAGES = 40;

export const DM_SETTLED_PROMPT_VERSION = "2026-10-11.1";

export const PROMISE_PROMPT_VERSION = "2026-10-12.2";

export const PROMISE_MIN_CONFIDENCE = 0.7;

export const PROMISE_CHANGE_GATE = "cue";

export const PROMISE_CHECK_PROMPT_VERSION = "2026-10-12.1";

export const PROMISE_CHECK_CUTOFFS = {
  moved: 0.7,
  closed: 0.85,
  done: 0.85,
  notPromise: 0.9,
} as const;

export const PROMISE_CHECK_TIMEOUT = Duration.minutes(3);

export const PROMISE_IDLE_CHECK_WINDOW = Duration.days(30);

export const PROMISE_DEFAULT_DUE_TIME = "17:00";

export const PROMISE_MAX_HORIZON = Duration.days(365);

export const PROMISE_DUE_SOON = Duration.hours(2);

export const PROMISE_OVERDUE_AFTER = Duration.hours(1);

export const PROMISE_SCAN_BATCH = 200;

export const CIRCLE_CHAT_PROMISE_CURSOR_KEY =
  "reintersect::dm-extras::circle-chat-promises::cursor";

export const FOLLOW_UP_SWEEP_BATCH = 200;

export const PROMISE_SWEEP_BATCH = 200;

export const dmStructureWindowKey = (pairKey: string) => `${DM_STRUCTURE_JOB}:${pairKey}`;

export const dmPairMemoryWindowKey = (pairKey: string) => `${DM_PAIR_MEMORY_JOB}:${pairKey}`;
