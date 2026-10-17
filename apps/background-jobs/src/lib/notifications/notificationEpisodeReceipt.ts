import { RedisError, RedisGenericCause } from "@reintersect/effect/errors";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Array, Duration, Effect, HashMap, Option, pipe, Schema } from "effect";
import { tryPipeline } from "./redis";

export interface NotificationEpisodeReceipt {
  memberId: string;
  notificationId: string;
  previousThroughActivityId?: string;
  throughActivityId: string;
}

interface ReadNotificationEpisodeReceiptsOptions {
  groupId: string;
  memberIds: string[];
  notificationType: string;
}

interface RecordNotificationEpisodeActivityOptions {
  activityId: string;
  episodes: ReadonlyArray<{ memberId: string; notificationId: string }>;
  groupId: string;
  notificationType: string;
}

interface NotificationEpisodeReceiptKeyOptions {
  groupId: string;
  memberId: string;
  notificationType: string;
}

const NOTIFICATION_EPISODE_RECEIPT_TTL = Duration.hours(24);

const StoredNotificationEpisodeReceiptSchema = Schema.Struct({
  notificationId: Schema.String,
  previousThroughActivityId: Schema.optional(Schema.String),
  throughActivityId: Schema.String,
});
const StoredRedisHashSchema = Schema.Record({ key: Schema.String, value: Schema.String });

const RECORD_NOTIFICATION_EPISODE_ACTIVITY_SCRIPT = `
local key = KEYS[1]
local activityId = ARGV[1]
local notificationId = ARGV[2]
local ttl = tonumber(ARGV[3])
local currentNotificationId = redis.call("HGET", key, "notificationId")
local throughActivityId = redis.call("HGET", key, "throughActivityId")

if not throughActivityId then
  redis.call(
    "HSET",
    key,
    "notificationId",
    notificationId,
    "throughActivityId",
    activityId
  )
elseif activityId > throughActivityId then
  if currentNotificationId ~= notificationId then
    redis.call(
      "HSET",
      key,
      "notificationId",
      notificationId,
      "previousThroughActivityId",
      throughActivityId
    )
  end

  redis.call("HSET", key, "throughActivityId", activityId)
end

redis.call("PEXPIRE", key, ttl)

return redis.call("HGETALL", key)
`;

const notificationEpisodeReceiptKey = ({
  groupId,
  memberId,
  notificationType,
}: NotificationEpisodeReceiptKeyOptions) =>
  `reintersect::notification-episodes::{${JSON.stringify([
    notificationType,
    groupId,
    memberId,
  ])}}::accepted-through`;

const notificationEpisodeReceiptError = (message: string, originalError?: unknown) =>
  new RedisError({
    cause: new RedisGenericCause({ message, originalError }),
  });

const decodeNotificationEpisodeReceipt = Effect.fn("notifications.decodeEpisodeReceipt")(
  (memberId: string, value: unknown) =>
    Effect.gen(function* () {
      const stored = yield* Schema.decodeUnknown(StoredRedisHashSchema)(value);
      if (Object.keys(stored).length === 0) {
        return Option.none<NotificationEpisodeReceipt>();
      }

      const receipt = yield* Schema.decodeUnknown(StoredNotificationEpisodeReceiptSchema)(stored);

      return Option.some({ memberId, ...receipt });
    }).pipe(
      Effect.mapError((error) =>
        notificationEpisodeReceiptError("Redis returned an invalid episode receipt", error),
      ),
    ),
);

export const readNotificationEpisodeReceipts = Effect.fn("notifications.readEpisodeReceipts")(
  function* ({ groupId, memberIds, notificationType }: ReadNotificationEpisodeReceiptsOptions) {
    if (memberIds.length === 0) return HashMap.empty<string, NotificationEpisodeReceipt>();

    const redis = yield* RedisClientService;
    const pipeline = redis.getConnection.pipeline();

    pipe(
      memberIds,
      Array.forEach((memberId) => {
        void pipeline.hgetall(
          notificationEpisodeReceiptKey({ groupId, memberId, notificationType }),
        );
      }),
    );

    const results = yield* tryPipeline(async () => await pipeline.exec(), pipeline);
    if (!results || results.length !== memberIds.length) {
      return yield* notificationEpisodeReceiptError("Redis returned invalid episode receipts");
    }

    const receipts = yield* Effect.forEach(memberIds, (memberId, index) => {
      const [commandError, result] = results[index] ?? [];
      if (commandError) {
        return notificationEpisodeReceiptError("Failed to read episode receipt", commandError);
      }

      return decodeNotificationEpisodeReceipt(memberId, result);
    });

    return pipe(
      receipts,
      Array.getSomes,
      Array.map((receipt) => [receipt.memberId, receipt] as const),
      HashMap.fromIterable,
    );
  },
);

export const recordNotificationEpisodeActivity = Effect.fn("notifications.recordEpisodeActivity")(
  function* ({
    activityId,
    episodes,
    groupId,
    notificationType,
  }: RecordNotificationEpisodeActivityOptions) {
    if (episodes.length === 0) return;

    const redis = yield* RedisClientService;
    const pipeline = redis.getConnection.pipeline();

    pipe(
      episodes,
      Array.forEach(({ memberId, notificationId }) => {
        void pipeline.eval(
          RECORD_NOTIFICATION_EPISODE_ACTIVITY_SCRIPT,
          1,
          notificationEpisodeReceiptKey({ groupId, memberId, notificationType }),
          activityId,
          notificationId,
          Duration.toMillis(NOTIFICATION_EPISODE_RECEIPT_TTL),
        );
      }),
    );

    const results = yield* tryPipeline(async () => await pipeline.exec(), pipeline);
    if (!results || results.length !== episodes.length) {
      return yield* notificationEpisodeReceiptError("Redis returned invalid episode receipts");
    }

    const failedResult = Array.findFirst(results, ([error]) => error !== null);
    if (Option.isSome(failedResult)) {
      return yield* notificationEpisodeReceiptError(
        "Failed to record notification episode activity",
        failedResult.value[0],
      );
    }
  },
);
