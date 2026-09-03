import { BackgroundJobs } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Effect } from "effect";
import { DbError, PushEndpointUnsupportedError } from "#errors/index";
import { CurrentSessionAndUser } from "#middleware/auth/definition";
import { PushRPC } from "#rpc";

// Only real browser push services may become delivery targets; an arbitrary
// endpoint would let an authenticated user steer the delivery worker's
// HTTPS POSTs at any host.
const SUPPORTED_PUSH_ENDPOINT_HOSTS = new Set([
  "android.googleapis.com",
  "fcm.googleapis.com",
  "jmt17.google.com",
  "updates.push.services.mozilla.com",
  "updates-autopush.stage.mozaws.net",
  "updates-autopush.dev.mozaws.net",
]);
const SUPPORTED_PUSH_ENDPOINT_HOST_SUFFIXES = [".notify.windows.com", ".push.apple.com"];

const isSupportedPushEndpoint = (endpoint: string) => {
  try {
    const { protocol, port, hostname } = new URL(endpoint);
    return (
      protocol === "https:" &&
      port === "" &&
      (SUPPORTED_PUSH_ENDPOINT_HOSTS.has(hostname) ||
        SUPPORTED_PUSH_ENDPOINT_HOST_SUFFIXES.some((suffix) => hostname.endsWith(suffix)))
    );
  } catch {
    return false;
  }
};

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
              activeEpisodeGroupId: null,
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

        if (!isSupportedPushEndpoint(endpoint)) {
          return yield* new PushEndpointUnsupportedError({
            message: "The push endpoint is not a supported browser push service",
          });
        }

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
