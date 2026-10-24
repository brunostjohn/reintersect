import type { CircleAgentRoutineRunPayload, RoutineTiming } from "./types.ts";
import { Duration } from "effect";

export const ROUTINE_LATE_GRACE = Duration.hours(2);

export const ROUTINE_SWEEP_BATCH_SIZE = 500;

export const ROUTINE_SWEEP_CONCURRENCY = 4;

export const ROUTINE_RUN_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 5000, jitter: 0.2 },
} as const;

export const routineLateMinutes = ({ plannedAt, now }: RoutineTiming) =>
  Math.floor(Duration.toMinutes(Duration.millis(Math.max(0, now - plannedAt))));

export const isPastRoutineGrace = ({ plannedAt, now }: RoutineTiming) =>
  now - plannedAt > Duration.toMillis(ROUTINE_LATE_GRACE);

export const routineRunKey = ({ routineId, plannedAt }: CircleAgentRoutineRunPayload) =>
  `${routineId}-${plannedAt}`;

export const circleAgentRoutineSourceKey = (payload: CircleAgentRoutineRunPayload) =>
  `circle-agent-routine-${routineRunKey(payload)}`;
