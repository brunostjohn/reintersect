import type { NotificationEncoded } from "@reintersect/effect/schema";
import { PrismaService } from "@reintersect/database";
import { memberFocusedRedisKey, REALTIME_ACTIVITY_FOCUS_TTL } from "@reintersect/effect/schema";
import { WebPush } from "@reintersect/effect/services";
import { Array, Effect, pipe } from "effect";
import { stringify } from "superjson";
import { takePendingPushNotificationDismissals } from "./pushDismissals";
import { readLivePresenceInstances } from "./redis";

interface StoredWebPushSubscription {
  id: string;
  endpoint: string;
  keysAuth: string;
  keysP256dh: string;
}

interface WebPushDelivery {
  payload: string;
  subscription: StoredWebPushSubscription;
}

const deliverWebPush = Effect.fn("notifications.deliverWebPush")(function* ({
  payload,
  subscription,
}: WebPushDelivery) {
  const db = yield* PrismaService;
  const push = yield* WebPush;

  yield* push
    .sendNotification(
      {
        endpoint: subscription.endpoint,
        keys: {
          auth: subscription.keysAuth,
          p256dh: subscription.keysP256dh,
        },
      },
      payload,
    )
    .pipe(
      Effect.asVoid,
      Effect.catchTag("WebPushSendError", ({ statusCode }) => {
        if (statusCode === 404 || statusCode === 410) {
          return db.userWebPushSubscription.deleteMany({ where: { id: subscription.id } }).pipe(
            Effect.tap(() =>
              Effect.logInfo("Pruned expired web push subscription", {
                statusCode,
                subscriptionId: subscription.id,
              }),
            ),
            Effect.asVoid,
          );
        }

        return Effect.logWarning("Web push delivery failed", {
          statusCode: statusCode ?? "unknown",
          subscriptionId: subscription.id,
        });
      }),
      Effect.catchAll(() =>
        Effect.logError("Web push delivery failed unexpectedly", {
          subscriptionId: subscription.id,
        }),
      ),
    );
});

const hasFocusedDashboard = Effect.fn("notifications.hasFocusedDashboard")(function* (
  memberId: string,
) {
  const instances = yield* readLivePresenceInstances(
    memberFocusedRedisKey(memberId),
    REALTIME_ACTIVITY_FOCUS_TTL,
  );

  return instances.length > 0;
});

export const sendNewNotificationPushes = Effect.fn("notifications.sendNewNotificationPushes")(
  (notifications: ReadonlyArray<NotificationEncoded>) =>
    Effect.gen(function* () {
      if (notifications.length === 0) return;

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
        select: {
          id: true,
          user: {
            select: {
              id: true,
              userWebPushSubscriptions: {
                select: {
                  id: true,
                  endpoint: true,
                  keysAuth: true,
                  keysP256dh: true,
                },
              },
            },
          },
        },
      });

      const deliveries = yield* Effect.forEach(
        members,
        (member) =>
          Effect.gen(function* () {
            if (member.user.userWebPushSubscriptions.length === 0) {
              return Array.empty<WebPushDelivery>();
            }

            const focused = yield* hasFocusedDashboard(member.id).pipe(
              Effect.catchAll(() =>
                Effect.logWarning("Failed to check focused dashboard presence; sending web push", {
                  memberId: member.id,
                }).pipe(Effect.as(false)),
              ),
            );
            if (focused) {
              return Array.empty<WebPushDelivery>();
            }

            const dismissedNotificationIds = yield* takePendingPushNotificationDismissals(
              member.user.id,
            ).pipe(
              Effect.catchAll(() =>
                Effect.logWarning("Failed to collect pending push notification dismissals", {
                  userId: member.user.id,
                }).pipe(Effect.as(Array.empty<string>())),
              ),
            );

            return pipe(
              notifications,
              Array.filter((notification) => notification.memberId === member.id),
              Array.flatMap((notification) => {
                const payload = stringify({
                  type: "newNotification",
                  data: notification,
                  ...(dismissedNotificationIds.length === 0 ? {} : { dismissedNotificationIds }),
                });

                return pipe(
                  member.user.userWebPushSubscriptions,
                  Array.map((subscription) => ({ payload, subscription })),
                );
              }),
            );
          }),
        { concurrency: 10 },
      ).pipe(Effect.map(Array.flatten));

      yield* Effect.forEach(deliveries, deliverWebPush, { concurrency: 10, discard: true });
    }).pipe(
      Effect.catchAll(() =>
        Effect.logError("Failed to prepare web push notification deliveries", {
          notificationCount: notifications.length,
        }),
      ),
    ),
);
