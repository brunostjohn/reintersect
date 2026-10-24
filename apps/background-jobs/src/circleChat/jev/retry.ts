import type { JevFailure } from "./types.ts";
import { isRetryableTypeSafeError } from "@reintersect/effect/errors";
import { Duration, Option, Schedule } from "effect";

export const JEV_RETRY_LIMIT = 5;

const retryAfterMs = (error: JevFailure) =>
  error._tag === "TypeSafeRequestError" && error.cause._tag === "TypeSafeRateLimitedCause"
    ? error.cause.retryAfterMs
    : Option.none<number>();

const jevBackoff = Schedule.exponential("500 millis").pipe(
  Schedule.union(Schedule.spaced("5 seconds")),
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(JEV_RETRY_LIMIT)),
  Schedule.whileInput(isRetryableTypeSafeError),
);

export const jevRetry = Schedule.identity<JevFailure>().pipe(
  Schedule.intersect(jevBackoff),
  Schedule.modifyDelay(([error], delay) =>
    Option.match(retryAfterMs(error), {
      onNone: () => delay,
      onSome: (millis) => Duration.max(delay, Duration.millis(millis)),
    }),
  ),
);
