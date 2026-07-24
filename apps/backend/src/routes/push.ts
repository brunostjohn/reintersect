import { BackgroundJobs } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Effect } from "effect";
import { DbError } from "@/errors";
import { CurrentSessionAndUser } from "@/middleware/auth/definition";
import { PushRPC } from "@/rpc";

export const PushRPCLive = PushRPC.toLayer(
  Effect.gen(function* () {
    yield* Effect.logTrace("Initializing PushRPC");

    return {
      MarkPushNotificationRead: Effect.fn("push.markPushNotificationRead")(function* ({ id }) {
        const db = yield* PrismaService;
        const schedule = yield* BackgroundJobs;
        const { user } = yield* CurrentSessionAndUser;

        const now = yield* Clock.currentTimeMillis;
        const { count } = yield* db.notification
          .updateMany({
            where: {
              id,
              isRead: false,
              member: { userId: user.id },
            },
            data: {
              isRead: true,
              readAt: new Date(now),
            },
          })
          .pipe(
            Effect.mapError(
              () => new DbError({ message: "Failed to mark push notification as read" }),
            ),
          );

        yield* schedule("queue-push-notification-dismissals", {
          payload: { userId: user.id, ids: [id] },
        }).pipe(
          Effect.tapError((error) =>
            Effect.logError("Failed to schedule push notification dismissal", {
              cause: error,
              notificationId: id,
              userId: user.id,
            }),
          ),
          Effect.ignore,
          Effect.when(() => count > 0),
        );

        return { markedRead: true as const };
      }),
      ReconcilePushNotifications: Effect.fn("push.reconcilePushNotifications")(function* ({ ids }) {
        const db = yield* PrismaService;
        const { user } = yield* CurrentSessionAndUser;

        const activeNotifications = yield* db.notification
          .findMany({
            where: {
              id: { in: Array.fromIterable(ids) },
              isRead: false,
              isArchived: false,
              isSnoozed: false,
              member: { userId: user.id },
            },
            select: { id: true },
          })
          .pipe(
            Effect.mapError(
              () => new DbError({ message: "Failed to reconcile push notifications" }),
            ),
          );

        return { activeIds: Array.map(activeNotifications, ({ id }) => id) };
      }),
      RegisterWebPushSubscription: Effect.fn("push.registerWebPushSubscription")(function* ({
        endpoint,
        expirationTime,
        keys,
      }) {
        const db = yield* PrismaService;
        const { user } = yield* CurrentSessionAndUser;

        const expiresAt =
          expirationTime === undefined || expirationTime === null ? null : new Date(expirationTime);
        const subscription = {
          userId: user.id,
          endpoint,
          expiresAt,
          keysAuth: keys.auth,
          keysP256dh: keys.p256dh,
        };

        yield* db.userWebPushSubscription
          .upsert({
            where: { endpoint },
            create: subscription,
            update: subscription,
            select: { id: true },
          })
          .pipe(
            Effect.mapError(
              () => new DbError({ message: "Failed to register web push subscription" }),
            ),
          );

        return { registered: true };
      }),
      UnregisterWebPushSubscription: Effect.fn("push.unregisterWebPushSubscription")(function* ({
        endpoint,
      }) {
        const db = yield* PrismaService;
        const { user } = yield* CurrentSessionAndUser;

        yield* db.userWebPushSubscription
          .deleteMany({
            where: { endpoint, userId: user.id },
          })
          .pipe(
            Effect.mapError(
              () => new DbError({ message: "Failed to unregister web push subscription" }),
            ),
          );

        return { registered: false };
      }),
    };
  }),
);
