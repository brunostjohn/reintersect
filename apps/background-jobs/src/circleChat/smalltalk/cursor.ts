import { Effect, Option } from "effect";
import { tryRedis } from "#lib/notifications/redis";

const ADVANCE_CURSOR_SCRIPT = `
local current = redis.call("GET", KEYS[1])
if not current or ARGV[1] > current then
  redis.call("SET", KEYS[1], ARGV[1])
  return 1
end
return 0
`;

const MARK_REWIND_SCRIPT = `
local current = redis.call("GET", KEYS[1])
if not current or ARGV[1] < current then
  redis.call("SET", KEYS[1], ARGV[1])
  return 1
end
return 0
`;

const CLEAR_REWIND_SCRIPT = `
if redis.call("GET", KEYS[1]) == ARGV[1] then
  return redis.call("DEL", KEYS[1])
end
return 0
`;

export const smalltalkCursorKey = (teamId: string) =>
  `reintersect::circle-chat::smalltalk-cursor::{${teamId}}`;

export const smalltalkRewindKey = (teamId: string) =>
  `reintersect::circle-chat::smalltalk-rewind::{${teamId}}`;

export const readSmalltalkCursor = Effect.fn("circleChat.smalltalk.readCursor")(function* (
  teamId: string,
) {
  const value = yield* tryRedis(async (redis) => redis.get(smalltalkCursorKey(teamId)));

  return Option.fromNullable(value);
});

export interface SmalltalkEntryOptions {
  readonly teamId: string;
  readonly entryId: string;
}

export const advanceSmalltalkCursor = Effect.fn("circleChat.smalltalk.advanceCursor")(function* ({
  teamId,
  entryId,
}: SmalltalkEntryOptions) {
  yield* tryRedis(async (redis) =>
    redis.eval(ADVANCE_CURSOR_SCRIPT, 1, smalltalkCursorKey(teamId), entryId),
  );
});

export const readSmalltalkRewind = Effect.fn("circleChat.smalltalk.readRewind")(function* (
  teamId: string,
) {
  const value = yield* tryRedis(async (redis) => redis.get(smalltalkRewindKey(teamId)));

  return Option.fromNullable(value);
});

export const markSmalltalkRewind = Effect.fn("circleChat.smalltalk.markRewind")(function* ({
  teamId,
  entryId,
}: SmalltalkEntryOptions) {
  yield* tryRedis(async (redis) =>
    redis.eval(MARK_REWIND_SCRIPT, 1, smalltalkRewindKey(teamId), entryId),
  );
});

export const clearSmalltalkRewind = Effect.fn("circleChat.smalltalk.clearRewind")(function* ({
  teamId,
  entryId,
}: SmalltalkEntryOptions) {
  yield* tryRedis(async (redis) =>
    redis.eval(CLEAR_REWIND_SCRIPT, 1, smalltalkRewindKey(teamId), entryId),
  );
});
