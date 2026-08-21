import type {
  NotificationDeliveryEncoded,
  NotificationEncoded,
  NotificationKey,
} from "@reintersect/effect/schema";
import type { ChainableCommander } from "ioredis";
import type { Notification as NotificationContent } from "./types";
import { PrismaService } from "@reintersect/database";
import { RedisClientService } from "@reintersect/effect/services";
import { currentTraceContext } from "@reintersect/effect/utils";
import { captureException } from "@sentry/bun";
import { Array, Effect, HashMap, Option, pipe, Record, Schema } from "effect";
import { stringify } from "superjson";
import { queuePushNotificationDismissals } from "./pushDismissals";
import { tryPipeline } from "./redis";
import { sendNewNotificationPushes } from "./webPush";

export const DigestPayloadSchema = Schema.Struct({
  memberId: Schema.String,
  groupId: Schema.String,
  payload: Schema.Any,
});

export const notificationKey = (memberId: string) => `reintersect::notifications::{${memberId}}`;

export const createNotificationDeliveries = Effect.fn("notifications.createNotificationDeliveries")(
  function* (notifications: ReadonlyArray<NotificationEncoded>) {
    const db = yield* PrismaService;

    const members = yield* db.member.findMany({
      where: {
        id: {
          in: pipe(
            notifications,
            Array.map(({ memberId }) => memberId),
          ),
        },
      },
      select: { id: true, organizationId: true },
    });
    const organizationsByMemberId = HashMap.fromIterable(
      pipe(
        members,
        Array.map(({ id, organizationId }) => [id, organizationId] as const),
      ),
    );

    return yield* Effect.forEach(notifications, (notification) =>
      pipe(
        organizationsByMemberId,
        HashMap.get(notification.memberId),
        Option.match({
          onNone: () =>
            Effect.dieMessage(
              `Notification recipient member ${notification.memberId} does not exist`,
            ),
          onSome: (organizationId) => Effect.succeed({ ...notification, organizationId }),
        }),
      ),
    );
  },
);

interface ReportRealtimePublishErrorOptions {
  readonly cause: unknown;
  readonly context: Readonly<Record<string, number | string>>;
  readonly message: string;
}

const reportRealtimePublishError = ({
  cause,
  context,
  message,
}: ReportRealtimePublishErrorOptions) =>
  Effect.sync(() => captureException(cause, { extra: context })).pipe(
    Effect.catchAllCause(() => Effect.void),
    Effect.zipRight(Effect.logError(message, { cause, ...context })),
  );

export const publishNotifications = Effect.fn("notifications.publishNotifications")(function* (
  deliveries: ReadonlyArray<NotificationDeliveryEncoded>,
  txn?: ChainableCommander,
) {
  const redis = yield* RedisClientService;
  const traceContext = yield* currentTraceContext;

  const pipeline = txn ?? redis.getConnection.pipeline();

  yield* Effect.annotateCurrentSpan({
    "messaging.batch.message_count": deliveries.length,
    "messaging.operation.name": "send",
    "messaging.system": "redis",
  });

  yield* Effect.forEach(deliveries, (delivery) =>
    Effect.try(() =>
      pipeline.publish(
        notificationKey(delivery.memberId),
        stringify(
          Option.match(traceContext, {
            onNone: () => delivery,
            onSome: (context) => ({ ...delivery, traceContext: context }),
          }),
        ),
      ),
    ).pipe(
      Effect.catchAll((cause) =>
        reportRealtimePublishError({
          cause,
          message: "Failed to serialize notification for publish",
          context: { notificationId: delivery.id },
        }),
      ),
    ),
  );

  if (!txn) {
    yield* tryPipeline(async () => await pipeline.exec(), pipeline).pipe(
      Effect.catchAll((cause) =>
        reportRealtimePublishError({
          cause,
          message: "Failed to publish realtime notifications",
          context: { notificationCount: deliveries.length },
        }),
      ),
    );
  }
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
  }: NotificationContent & { notificationType: string },
  txn?: ChainableCommander,
) {
  const db = yield* PrismaService;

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
  const deliveries = yield* createNotificationDeliveries(notifications);

  yield* publishNotifications(deliveries, txn);
  yield* sendNewNotificationPushes(deliveries);
});

export const deleteNotificationsByDeleteKeys = Effect.fn("deleteNotificationsByDeleteKeys")(
  function* (deleteKeys: ReadonlyArray<NotificationKey>) {
    if (Array.isEmptyReadonlyArray(deleteKeys)) return [];

    const db = yield* PrismaService;
    const notifications = yield* db.notification.findMany({
      where: {
        deleteKeys: {
          hasSome: Array.fromIterable(deleteKeys),
        },
      },
      select: {
        id: true,
        member: {
          select: {
            userId: true,
          },
        },
      },
    });

    yield* Effect.annotateCurrentSpan({ count: notifications.length });

    if (notifications.length === 0) {
      return [];
    }

    const notificationIds = pipe(
      notifications,
      Array.map(({ id }) => id),
    );
    const notificationsByUser = pipe(
      notifications,
      Array.groupBy(({ member }) => member.userId),
      Record.toEntries,
    );

    yield* db.notification.deleteMany({
      where: {
        id: {
          in: notificationIds,
        },
      },
    });

    yield* Effect.log({ notificationIds }, "Deleted notifications");

    yield* Effect.forEach(
      notificationsByUser,
      ([userId, userNotifications]) =>
        queuePushNotificationDismissals(
          userId,
          pipe(
            userNotifications,
            Array.map(({ id }) => id),
          ),
        ).pipe(
          Effect.catchAll(() =>
            Effect.logError("Failed to queue deleted push notification dismissals", {
              notificationCount: userNotifications.length,
              userId,
            }),
          ),
        ),
      { discard: true },
    );

    return notificationIds;
  },
);

export const deleteNotificationsByDeleteKey = Effect.fn("deleteNotificationsByDeleteKey")(
  function* (deleteKey: NotificationKey) {
    return yield* deleteNotificationsByDeleteKeys([deleteKey]);
  },
);
