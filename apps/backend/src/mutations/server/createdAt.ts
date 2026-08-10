import { decodeUlidTime, withUlidTimestamp } from "@reintersect/database/ulid";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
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

interface ClampEventArgsOptions {
  eventId: string;
  createdAt: number;
  floorMs?: number;
}

export const clampEventArgs = Effect.fn("clampEventArgs")(function* ({
  eventId,
  createdAt,
  floorMs,
}: ClampEventArgsOptions) {
  if (decodeUlidTime(eventId) !== createdAt) {
    return yield* Effect.fail(
      new InvalidArgumentException({
        message: "eventId timestamp must equal createdAt",
        argumentName: "eventId",
      }),
    );
  }

  const clamped = yield* clampCreatedAt(createdAt);
  const effective = floorMs === undefined ? clamped : Math.max(clamped, floorMs + 1);

  return {
    createdAt: effective,
    eventId: effective === createdAt ? eventId : withUlidTimestamp(eventId, effective),
  };
});
