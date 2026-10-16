import { Array, Duration, Effect, Predicate, Schedule } from "effect";

const READ_RETRY_ATTEMPTS = 2;
const READ_RETRY_BASE_DELAY = Duration.millis(200);

const TRANSIENT_TAGS = [
  "ReintersectSdkNetworkError",
  "ReintersectSdkTimeoutError",
  "ReintersectApiServiceUnavailableError",
] as const;

const isTransient = (error: unknown) =>
  Array.some(TRANSIENT_TAGS, (tag) => Predicate.isTagged(error, tag));

const READ_RETRY_SCHEDULE = Schedule.recurWhile(isTransient).pipe(
  Schedule.intersect(Schedule.exponential(READ_RETRY_BASE_DELAY)),
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(READ_RETRY_ATTEMPTS)),
);

export const retryRead = <A, E>(read: Effect.Effect<A, E>) =>
  Effect.retry(read, READ_RETRY_SCHEDULE);
