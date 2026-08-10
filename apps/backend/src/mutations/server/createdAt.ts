import { Clock, Duration, Effect } from "effect";

export const CREATED_AT_PAST_TOLERANCE = Duration.minutes(5);
export const CREATED_AT_FUTURE_TOLERANCE = Duration.seconds(1);

export const clampCreatedAt = Effect.fn("clampCreatedAt")(function* (createdAt: number) {
  const now = yield* Clock.currentTimeMillis;

  return Math.min(
    Math.max(createdAt, now - Duration.toMillis(CREATED_AT_PAST_TOLERANCE)),
    now + Duration.toMillis(CREATED_AT_FUTURE_TOLERANCE),
  );
});
