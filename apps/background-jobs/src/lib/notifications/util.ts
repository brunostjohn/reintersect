import type { NotificationKey } from "@reintersect/effect/schema";
import type { ChainableCommander, Cluster, Redis } from "ioredis";
import type { Notification } from "./types";
import { PrismaService } from "@reintersect/database";
import { RedisError, RedisGenericCause } from "@reintersect/effect/errors";
import { NotificationSchema } from "@reintersect/effect/schema";
import { RedisClientService } from "@reintersect/effect/services";
import { captureException } from "@sentry/bun";
import { Array, Effect, pipe, Schema } from "effect";
import { stringify } from "superjson";

export const DigestPayloadSchema = Schema.Struct({
  memberId: Schema.String,
  groupId: Schema.String,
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
export const serializeNotification = (notification: unknown) =>
  stringify(Schema.decodeUnknownSync(NotificationSchema)(notification));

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
