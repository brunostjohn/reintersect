import { Array, Chunk, Duration, Effect, Option, Schedule } from "effect";
import {
  APP_LIFECYCLE_MAX_ATTEMPTS,
  APP_LIFECYCLE_RETRY_BASE,
  APP_LIFECYCLE_RETRY_CAP,
} from "#apps/delivery/types";

const APP_LIFECYCLE_RETRY_SCHEDULE = Schedule.exponential(APP_LIFECYCLE_RETRY_BASE).pipe(
  Schedule.union(Schedule.spaced(APP_LIFECYCLE_RETRY_CAP)),
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(APP_LIFECYCLE_MAX_ATTEMPTS - 1)),
);

export const nextLifecycleRetryDelay = (failedAttempts: number) =>
  Schedule.run(
    Schedule.delays(APP_LIFECYCLE_RETRY_SCHEDULE),
    0,
    Array.range(1, Math.max(1, failedAttempts)),
  ).pipe(
    Effect.map((delays) =>
      Chunk.get(delays, failedAttempts - 1).pipe(
        Option.filter(Duration.greaterThan(Duration.zero)),
      ),
    ),
  );
