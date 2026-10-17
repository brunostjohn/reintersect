import { RedisError, RedisGenericCause } from "@reintersect/effect/errors";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Array, Duration, Effect, Option, pipe, Schema } from "effect";
import { tryPipeline, tryRedis } from "./redis";

export interface NotificationEpisodeActivity {
  id: string;
  occurredAt: number;
}

export interface NotificationEpisodeWindow {
  deadlineAt: number;
  lastActivityAt: number;
  notificationId: string;
  startedAt: number;
  throughActivityId: string;
}

export interface ScheduledNotificationEpisodeWindow extends NotificationEpisodeWindow {
  memberId: string;
}

interface AdvanceNotificationEpisodeWindowsOptions {
  activity: NotificationEpisodeActivity;
  episodes: ReadonlyArray<{
    memberId: string;
    maximumDuration: Duration.Duration;
    notificationId: string;
    quietPeriod: Duration.Duration;
  }>;
}

interface CompleteNotificationEpisodeWindowOptions {
  maximumDuration: Duration.Duration;
  quietPeriod: Duration.Duration;
  window: NotificationEpisodeWindow;
}

const NOTIFICATION_EPISODE_WINDOW_TTL = Duration.hours(24);

const AdvanceWindowResultSchema = Schema.Tuple(
  Schema.String,
  Schema.Number,
  Schema.Number,
  Schema.Number,
);

const CompleteWindowResultSchema = Schema.Union(
  Schema.Tuple(Schema.Literal("cleared")),
  Schema.Tuple(
    Schema.Literal("pending"),
    Schema.String,
    Schema.Number,
    Schema.Number,
    Schema.Number,
  ),
);

const StoredWindowSchema = Schema.Struct({
  deadlineAt: Schema.NumberFromString,
  lastActivityAt: Schema.NumberFromString,
  startedAt: Schema.NumberFromString,
  throughActivityId: Schema.String,
});

const ADVANCE_NOTIFICATION_EPISODE_WINDOW_SCRIPT = `
local key = KEYS[1]
local activityId = ARGV[1]
local activityAt = tonumber(ARGV[2])
local quietPeriod = tonumber(ARGV[3])
local maximumDuration = tonumber(ARGV[4])
local ttl = tonumber(ARGV[5])

local throughActivityId = redis.call("HGET", key, "throughActivityId")
local startedAt = tonumber(redis.call("HGET", key, "startedAt"))
local lastActivityAt = tonumber(redis.call("HGET", key, "lastActivityAt"))
local deadlineAt = tonumber(redis.call("HGET", key, "deadlineAt"))

if not throughActivityId then
  throughActivityId = activityId
  startedAt = activityAt
  lastActivityAt = activityAt
  deadlineAt = math.min(activityAt + quietPeriod, startedAt + maximumDuration)
elseif activityId > throughActivityId then
  throughActivityId = activityId
  lastActivityAt = math.max(lastActivityAt, activityAt)
  deadlineAt = math.min(lastActivityAt + quietPeriod, startedAt + maximumDuration)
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
  deadlineAt
)
redis.call("PEXPIRE", key, ttl)

return { throughActivityId, startedAt, lastActivityAt, deadlineAt }
`;

const COMPLETE_NOTIFICATION_EPISODE_WINDOW_SCRIPT = `
local key = KEYS[1]
local digestedThroughActivityId = ARGV[1]
local quietPeriod = tonumber(ARGV[2])
local maximumDuration = tonumber(ARGV[3])
local ttl = tonumber(ARGV[4])
local throughActivityId = redis.call("HGET", key, "throughActivityId")

if not throughActivityId then
  return { "cleared" }
end

if throughActivityId <= digestedThroughActivityId then
  redis.call("DEL", key)
  return { "cleared" }
end

local lastActivityAt = tonumber(redis.call("HGET", key, "lastActivityAt"))
local startedAt = lastActivityAt
local deadlineAt = math.min(lastActivityAt + quietPeriod, startedAt + maximumDuration)

redis.call(
  "HSET",
  key,
  "startedAt",
  startedAt,
  "deadlineAt",
  deadlineAt
)
redis.call("PEXPIRE", key, ttl)

return { "pending", throughActivityId, startedAt, lastActivityAt, deadlineAt }
`;

const notificationEpisodeWindowKey = (notificationId: string) =>
  `reintersect::notification-episodes::{${notificationId}}::window`;

const notificationEpisodeWindowError = (message: string, originalError?: unknown) =>
  new RedisError({
    cause: new RedisGenericCause({ message, originalError }),
  });

export const advanceNotificationEpisodeWindows = Effect.fn("notifications.advanceEpisodeWindows")(
  function* ({ activity, episodes }: AdvanceNotificationEpisodeWindowsOptions) {
    const redis = yield* RedisClientService;
    const pipeline = redis.getConnection.pipeline();

    pipe(
      episodes,
      Array.forEach(({ maximumDuration, notificationId, quietPeriod }) => {
        void pipeline.eval(
          ADVANCE_NOTIFICATION_EPISODE_WINDOW_SCRIPT,
          1,
          notificationEpisodeWindowKey(notificationId),
          activity.id,
          activity.occurredAt,
          Duration.toMillis(quietPeriod),
          Duration.toMillis(maximumDuration),
          Duration.toMillis(NOTIFICATION_EPISODE_WINDOW_TTL),
        );
      }),
    );

    const results = yield* tryPipeline(async () => await pipeline.exec(), pipeline);
    if (!results || results.length !== episodes.length) {
      return yield* notificationEpisodeWindowError("Redis returned invalid episode windows");
    }

    return yield* Effect.forEach(episodes, ({ memberId, notificationId }, index) => {
      const [commandError, result] = results[index] ?? [];
      if (commandError) {
        return notificationEpisodeWindowError(
          "Failed to advance notification episode",
          commandError,
        );
      }

      return Schema.decodeUnknown(AdvanceWindowResultSchema)(result).pipe(
        Effect.map(([throughActivityId, startedAt, lastActivityAt, deadlineAt]) => ({
          deadlineAt,
          lastActivityAt,
          memberId,
          notificationId,
          startedAt,
          throughActivityId,
        })),
        Effect.mapError((error) =>
          notificationEpisodeWindowError("Redis returned an invalid episode window", error),
        ),
      );
    });
  },
);

export const readNotificationEpisodeWindow = Effect.fn("notifications.readEpisodeWindow")(
  function* (notificationId: string) {
    const stored = yield* tryRedis(async (redis) =>
      redis.hgetall(notificationEpisodeWindowKey(notificationId)),
    );

    return yield* pipe(
      Object.keys(stored).length === 0 ? Option.none() : Option.some(stored),
      Option.match({
        onNone: () => Effect.succeed(Option.none<NotificationEpisodeWindow>()),
        onSome: (value) =>
          Schema.decodeUnknown(StoredWindowSchema)(value).pipe(
            Effect.map((window) => Option.some({ ...window, notificationId })),
            Effect.mapError((error) =>
              notificationEpisodeWindowError("Redis returned an invalid episode window", error),
            ),
          ),
      }),
    );
  },
);

export const completeNotificationEpisodeWindow = Effect.fn("notifications.completeEpisodeWindow")(
  function* ({ maximumDuration, quietPeriod, window }: CompleteNotificationEpisodeWindowOptions) {
    const result = yield* tryRedis(async (redis) =>
      redis.eval(
        COMPLETE_NOTIFICATION_EPISODE_WINDOW_SCRIPT,
        1,
        notificationEpisodeWindowKey(window.notificationId),
        window.throughActivityId,
        Duration.toMillis(quietPeriod),
        Duration.toMillis(maximumDuration),
        Duration.toMillis(NOTIFICATION_EPISODE_WINDOW_TTL),
      ),
    );
    const decoded = yield* Schema.decodeUnknown(CompleteWindowResultSchema)(result).pipe(
      Effect.mapError((error) =>
        notificationEpisodeWindowError("Redis returned an invalid completed episode window", error),
      ),
    );

    if (decoded[0] === "cleared") return Option.none<NotificationEpisodeWindow>();

    const [, throughActivityId, startedAt, lastActivityAt, deadlineAt] = decoded;
    return Option.some({
      deadlineAt,
      lastActivityAt,
      notificationId: window.notificationId,
      startedAt,
      throughActivityId,
    });
  },
);

export const deleteNotificationEpisodeWindow = Effect.fn("notifications.deleteEpisodeWindow")(
  function* (notificationId: string) {
    yield* tryRedis(async (redis) => redis.del(notificationEpisodeWindowKey(notificationId)));
  },
);
