import { RedisError, RedisGenericCause } from "@reintersect/effect/errors";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Array, Duration, Effect, Option, Schema } from "effect";
import { tryPipeline, tryRedis } from "#lib/notifications/redis";

export interface QuietWindowTiming {
  readonly quietPeriod: Duration.Duration;
  readonly maximumDuration: Duration.Duration;
  readonly maximumCount?: number;
}

export interface QuietWindowActivity {
  readonly id: string;
  readonly occurredAt: number;
}

export interface QuietWindow {
  readonly key: string;
  readonly throughActivityId: string;
  readonly startedAt: number;
  readonly lastActivityAt: number;
  readonly deadlineAt: number;
  readonly count: number;
}

export interface QuietWindowTarget {
  readonly key: string;
  readonly timing: QuietWindowTiming;
}

export interface AdvanceQuietWindowsOptions {
  readonly activity: QuietWindowActivity;
  readonly windows: ReadonlyArray<QuietWindowTarget>;
}

export interface CompleteQuietWindowOptions extends QuietWindowTarget {
  readonly digestedThroughId: string;
}

const QUIET_WINDOW_TTL = Duration.hours(24);

const UNBOUNDED_COUNT = 0;

const WindowTupleSchema = Schema.Tuple(
  Schema.String,
  Schema.Number,
  Schema.Number,
  Schema.Number,
  Schema.Number,
);

const CompleteResultSchema = Schema.Union(
  Schema.Tuple(Schema.Literal("cleared")),
  Schema.Tuple(
    Schema.Literal("pending"),
    Schema.String,
    Schema.Number,
    Schema.Number,
    Schema.Number,
    Schema.Number,
  ),
);

const StoredWindowSchema = Schema.Struct({
  throughActivityId: Schema.String,
  startedAt: Schema.NumberFromString,
  lastActivityAt: Schema.NumberFromString,
  deadlineAt: Schema.NumberFromString,
  count: Schema.optionalWith(Schema.NumberFromString, { default: () => 1 }),
});

const DEADLINE_LUA = `
local function deadlineOf(startedAt, lastActivityAt, count, quietPeriod, maximumDuration, maximumCount)
  local deadline = math.min(lastActivityAt + quietPeriod, startedAt + maximumDuration)
  if maximumCount > 0 and count >= maximumCount then
    return math.min(deadline, lastActivityAt)
  end
  return deadline
end
`;

const ADVANCE_QUIET_WINDOW_SCRIPT = `${DEADLINE_LUA}
local key = KEYS[1]
local activityId = ARGV[1]
local activityAt = tonumber(ARGV[2])
local quietPeriod = tonumber(ARGV[3])
local maximumDuration = tonumber(ARGV[4])
local maximumCount = tonumber(ARGV[5])
local ttl = tonumber(ARGV[6])

local throughActivityId = redis.call("HGET", key, "throughActivityId")
local startedAt = tonumber(redis.call("HGET", key, "startedAt"))
local lastActivityAt = tonumber(redis.call("HGET", key, "lastActivityAt"))
local deadlineAt = tonumber(redis.call("HGET", key, "deadlineAt"))
local count = tonumber(redis.call("HGET", key, "count")) or 1

if not throughActivityId then
  throughActivityId = activityId
  startedAt = activityAt
  lastActivityAt = activityAt
  count = 1
  deadlineAt = deadlineOf(startedAt, lastActivityAt, count, quietPeriod, maximumDuration, maximumCount)
elseif activityId > throughActivityId then
  throughActivityId = activityId
  lastActivityAt = math.max(lastActivityAt, activityAt)
  count = count + 1
  deadlineAt = deadlineOf(startedAt, lastActivityAt, count, quietPeriod, maximumDuration, maximumCount)
end

redis.call(
  "HSET",
  key,
  "throughActivityId",
  throughActivityId,
  "startedAt",
  startedAt,
  "lastActivityAt",
  lastActivityAt,
  "deadlineAt",
  deadlineAt,
  "count",
  count
)
redis.call("PEXPIRE", key, ttl)

return { throughActivityId, startedAt, lastActivityAt, deadlineAt, count }
`;

const COMPLETE_QUIET_WINDOW_SCRIPT = `${DEADLINE_LUA}
local key = KEYS[1]
local digestedThroughId = ARGV[1]
local quietPeriod = tonumber(ARGV[2])
local maximumDuration = tonumber(ARGV[3])
local maximumCount = tonumber(ARGV[4])
local ttl = tonumber(ARGV[5])
local throughActivityId = redis.call("HGET", key, "throughActivityId")

if not throughActivityId then
  return { "cleared" }
end

if throughActivityId <= digestedThroughId then
  redis.call("DEL", key)
  return { "cleared" }
end

local lastActivityAt = tonumber(redis.call("HGET", key, "lastActivityAt"))
local startedAt = lastActivityAt
local count = 1
local deadlineAt = deadlineOf(startedAt, lastActivityAt, count, quietPeriod, maximumDuration, maximumCount)

redis.call("HSET", key, "startedAt", startedAt, "deadlineAt", deadlineAt, "count", count)
redis.call("PEXPIRE", key, ttl)

return { "pending", throughActivityId, startedAt, lastActivityAt, deadlineAt, count }
`;

const windowRedisKey = (key: string) => `reintersect::quiet-windows::{${key}}::window`;

const quietWindowError = (message: string, originalError?: unknown) =>
  new RedisError({ cause: new RedisGenericCause({ message, originalError }) });

const timingArgs = ({ quietPeriod, maximumDuration, maximumCount }: QuietWindowTiming) => [
  Duration.toMillis(quietPeriod),
  Duration.toMillis(maximumDuration),
  maximumCount ?? UNBOUNDED_COUNT,
];

export const quietWindowJobKey = ({ key, deadlineAt }: Pick<QuietWindow, "key" | "deadlineAt">) =>
  `${key}-${deadlineAt}`;

export const isQuietWindowDue = (window: Pick<QuietWindow, "deadlineAt">, nowMs: number) =>
  nowMs >= window.deadlineAt;

export const advanceQuietWindows = Effect.fn("jobs.quietWindow.advance")(function* ({
  activity,
  windows,
}: AdvanceQuietWindowsOptions) {
  const redis = yield* RedisClientService;

  const pipeline = redis.getConnection.pipeline();

  Array.forEach(windows, ({ key, timing }) => {
    void pipeline.eval(
      ADVANCE_QUIET_WINDOW_SCRIPT,
      1,
      windowRedisKey(key),
      activity.id,
      activity.occurredAt,
      ...timingArgs(timing),
      Duration.toMillis(QUIET_WINDOW_TTL),
    );
  });

  const results = yield* tryPipeline(async () => await pipeline.exec(), pipeline);

  if (!results || results.length !== windows.length) {
    return yield* quietWindowError("Redis returned invalid quiet windows");
  }

  return yield* Effect.forEach(windows, ({ key }, index) => {
    const [commandError, result] = results[index] ?? [];

    if (commandError) return quietWindowError("Failed to advance a quiet window", commandError);

    return Schema.decodeUnknown(WindowTupleSchema)(result).pipe(
      Effect.map(
        ([throughActivityId, startedAt, lastActivityAt, deadlineAt, count]): QuietWindow => ({
          key,
          throughActivityId,
          startedAt,
          lastActivityAt,
          deadlineAt,
          count,
        }),
      ),
      Effect.mapError((error) => quietWindowError("Redis returned an invalid quiet window", error)),
    );
  });
});

export const readQuietWindow = Effect.fn("jobs.quietWindow.read")(function* (key: string) {
  const stored = yield* tryRedis(async (redis) => redis.hgetall(windowRedisKey(key)));

  if (Object.keys(stored).length === 0) return Option.none<QuietWindow>();

  return yield* Schema.decodeUnknown(StoredWindowSchema)(stored).pipe(
    Effect.map((window): Option.Option<QuietWindow> => Option.some({ ...window, key })),
    Effect.mapError((error) => quietWindowError("Redis returned an invalid quiet window", error)),
  );
});

export const completeQuietWindow = Effect.fn("jobs.quietWindow.complete")(function* ({
  key,
  timing,
  digestedThroughId,
}: CompleteQuietWindowOptions) {
  const result = yield* tryRedis(async (redis) =>
    redis.eval(
      COMPLETE_QUIET_WINDOW_SCRIPT,
      1,
      windowRedisKey(key),
      digestedThroughId,
      ...timingArgs(timing),
      Duration.toMillis(QUIET_WINDOW_TTL),
    ),
  );
  const decoded = yield* Schema.decodeUnknown(CompleteResultSchema)(result).pipe(
    Effect.mapError((error) =>
      quietWindowError("Redis returned an invalid completed quiet window", error),
    ),
  );

  if (decoded[0] === "cleared") return Option.none<QuietWindow>();

  const [, throughActivityId, startedAt, lastActivityAt, deadlineAt, count] = decoded;

  return Option.some<QuietWindow>({
    key,
    throughActivityId,
    startedAt,
    lastActivityAt,
    deadlineAt,
    count,
  });
});

export const deleteQuietWindow = Effect.fn("jobs.quietWindow.delete")(function* (key: string) {
  yield* tryRedis(async (redis) => redis.del(windowRedisKey(key)));
});
