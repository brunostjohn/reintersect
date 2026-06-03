import type { NotificationKey } from "@reintersect/effect/schema";
import type { ChainableCommander, Cluster, Redis } from "ioredis";
import type { DigestOptions, Notification } from "./types";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { RedisError, RedisGenericCause } from "@reintersect/effect/errors";
import { NotificationSchema } from "@reintersect/effect/schema";
import { RedisClientService } from "@reintersect/effect/services";
import { captureException } from "@sentry/bun";
import { Array, Effect, Option, pipe, Schema } from "effect";
import { stringify } from "superjson";
import { type NotificationQueueData, NotificationsOnWorker } from "@/services";

export const DigestPayloadSchema = Schema.Struct({
  memberId: Schema.String,
  digestKey: Schema.String,
  payload: Schema.Any,
});

export const tryRedis = Effect.fn(function* <T>(fn: (redis: Redis | Cluster) => Promise<T>) {
  const redis = yield* RedisClientService;

  return yield* Effect.tryPromise({
    try: async () => await fn(redis.getConnection),
    catch: (error) =>
      new RedisError({
        cause: new RedisGenericCause({ message: "Redis operation failed", originalError: error }),
      }),
  });
});

export const tryPipeline = <Ret>(
  fn: (txn: ChainableCommander) => Promise<Ret>,
  txn: ChainableCommander,
) =>
  Effect.tryPromise({
    try: async () => await fn(txn),
    catch: (error) =>
      new RedisError({
        cause: new RedisGenericCause({
          message: "Redis pipeline operation failed",
          originalError: error,
        }),
      }),
  });

export const notificationKey = (memberId: string) => `reintersect::notifications::{${memberId}}`;
export const digestArrayKey = (memberId: string, digestKey: string) =>
  `reintersect::digests::{${digestKey}::${memberId}}`;
export const digestDateTimeKey = (memberId: string, digestKey: string) =>
  `reintersect::digests::{${digestKey}::${memberId}}::datetime`;

export const serializeNotification = (notification: unknown) =>
  stringify(Schema.decodeUnknownSync(NotificationSchema)(notification));

export const checkIfHasDigestKeySingle = (
  digestKey: string,
  memberId: string,
  pipeline: ChainableCommander,
) => pipeline.get(digestDateTimeKey(memberId, digestKey));

export const checkIfHasDigestKey = Effect.fn("notifications.checkIfHasDigestKey")(function* (
  digestKey: string,
  memberIds: string[],
) {
  const redis = yield* RedisClientService;
  const pipeline = redis.getConnection.pipeline();

  pipe(
    memberIds,
    Array.forEach((memberId) => void checkIfHasDigestKeySingle(digestKey, memberId, pipeline)),
  );

  return yield* tryPipeline(async () => await pipeline.exec(), pipeline).pipe(
    Effect.andThen((results) => Option.fromNullable(results)),
    Effect.andThen((results) =>
      pipe(
        results,
        Array.map(([_, result], index) => ({
          memberId: memberIds[index],
          hasDigestKey: !!(result as string),
        })),
        Option.fromNullable,
      ),
    ),
  );
});

export const createNotifications = Effect.fn("notifications.createNotifications")(function* (
  memberIds: string[],
  {
    body,
    subject,
    avatar,
    redirectUrl,
    data,
    notificationType,
    primaryAction,
    secondaryAction,
    tags,
    deleteKeys,
    readKeys,
  }: Notification & { notificationType: string },
  txn?: ChainableCommander,
) {
  const db = yield* PrismaService;
  const redis = yield* RedisClientService;

  const notifications = yield* db.notification.createManyAndReturn({
    data: pipe(
      memberIds,
      Array.map((memberId) => ({
        memberId,
        body,
        subject,
        avatar,
        redirectUrl,
        deleteKeys,
        readKeys,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        data: data as any,
        notificationType,
        primaryActionLabel: primaryAction?.label,
        primaryActionUrl: primaryAction?.url,
        secondaryActionLabel: secondaryAction?.label,
        secondaryActionUrl: secondaryAction?.url,
        tags,
      })),
    ),
  });

  const pipeline = txn ?? redis.getConnection.pipeline();

  yield* Effect.forEach(notifications, (notification) =>
    Effect.try({
      try: () =>
        pipeline.publish(
          notificationKey(notification.memberId),
          serializeNotification(notification),
        ),
      catch: (error) => {
        captureException(error);
        return error;
      },
    }).pipe(
      Effect.catchAll((cause) =>
        Effect.logError("Failed to serialize notification for publish", {
          cause,
          notificationId: notification.id,
        }),
      ),
    ),
  );

  if (!txn) yield* tryPipeline(async () => await pipeline.exec(), pipeline);
});

export const deleteNotificationsByDeleteKey = Effect.fn("deleteNotificationsByDeleteKey")(
  function* (deleteKey: NotificationKey) {
    const db = yield* PrismaService;
    const notifications = yield* db.notification.findMany({
      where: {
        deleteKeys: {
          has: deleteKey,
        },
      },
      select: {
        id: true,
      },
    });

    yield* Effect.annotateCurrentSpan({ count: notifications.length });

    if (notifications.length === 0) {
      return;
    }

    const notificationIds = notifications.map(({ id }) => id);

    yield* db.notification.deleteMany({
      where: {
        id: {
          in: notificationIds,
        },
      },
    });

    yield* Effect.log({ notificationIds }, "Deleted notifications");

    return notificationIds;
  },
);

export const createDigestKeys = (
  memberIds: string[],
  digestKey: string,
  txn: ChainableCommander,
) => {
  const timenow = Date.now();

  pipe(
    memberIds,
    Array.forEach((memberId) => void txn.set(digestDateTimeKey(memberId, digestKey), timenow)),
  );
};

const getMultiplier = (unit: "minutes" | "hours" | "days" | "seconds" | "weeks" | "months") => {
  if (unit === "minutes") {
    return 1000 * 60;
  }
  if (unit === "hours") {
    return 1000 * 60 * 60;
  }
  if (unit === "days") {
    return 1000 * 60 * 60 * 24;
  }
  if (unit === "seconds") {
    return 1000;
  }
  if (unit === "weeks") {
    return 1000 * 60 * 60 * 24 * 7;
  }
  if (unit === "months") {
    return 1000 * 60 * 60 * 24 * 30;
  }
  throw new Error("Invalid unit");
};

export const saveEventIdx = (
  eventIdx: string[] | string,
  memberId: string,
  digestKey: string,
  txn: ChainableCommander,
) => {
  txn.lpush(
    digestArrayKey(memberId, digestKey),
    ...(Array.isArray(eventIdx) ? eventIdx : [eventIdx]),
  );
};

export const saveEventIdxToAllMembers = (
  eventIdx: string[] | string,
  memberIds: string[],
  digestKey: string,
  txn: ChainableCommander,
) =>
  pipe(
    memberIds,
    Array.forEach((memberId) => void saveEventIdx(eventIdx, memberId, digestKey, txn)),
  );

export const scheduleFollowingJobs = Effect.fn("scheduleFollowingJobs")(function* (
  memberIds: string[],
  jobId: string,
  digest: DigestOptions,
  payload: unknown,
) {
  const queue = yield* NotificationsOnWorker;
  const timestamp = Date.now();

  const jobs = pipe(
    memberIds,
    Array.map((memberId) => ({
      name: `${jobId}-${memberId}`,
      data: {
        id: createId(),
        jobId,
        notificationId: jobId,
        timestamp,
        payload: {
          digestKey: digest.key,
          memberId,
          payload,
        },
      } satisfies NotificationQueueData,
      opts: {
        delay: getMultiplier(digest.unit) * digest.amount,
        deduplication: {
          id: `${jobId}-${memberId}`,
        },
      },
    })),
  );
  yield* queue.addBulk(jobs);
});
