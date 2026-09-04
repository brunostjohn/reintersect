import type { NotificationDeliveryEncoded } from "@reintersect/effect/schema";
import { PrismaService } from "@reintersect/database";
import { memberFocusedRedisKey, REALTIME_ACTIVITY_FOCUS_TTL } from "@reintersect/effect/schema";
import { WebPush } from "@reintersect/effect/services";
import { captureException } from "@sentry/bun";
import { Array, Cause, Effect, Option, pipe } from "effect";
import { captureSentNotification } from "./notificationSent";
import { takePendingPushNotificationDismissals } from "./pushDismissals";
import { readLivePresenceInstances } from "./redis";
import { serializeWebPushPayload } from "./webPushPayload";

interface StoredWebPushSubscription {
  id: string;
  endpoint: string;
  keysAuth: string;
  keysP256dh: string;
}

interface WebPushDelivery {
  delivery: NotificationDeliveryEncoded;
  userId: string;
  payload: string;
  subscription: StoredWebPushSubscription;
}

interface ReportWebPushErrorOptions {
  readonly context: Readonly<Record<string, boolean | number | string>>;
  readonly error: unknown;
  readonly message: string;
}

const reportWebPushError = ({ context, error, message }: ReportWebPushErrorOptions) =>
  Effect.sync(() => captureException(error, { extra: context })).pipe(
    Effect.catchAllCause(() => Effect.void),
    Effect.zipRight(Effect.logError(message, context)),
  );

const deliverWebPush = Effect.fn("notifications.deliverWebPush")(function* ({
  payload,
  subscription,
}: WebPushDelivery) {
  const db = yield* PrismaService;
  const push = yield* WebPush;

  return yield* push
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
      Effect.as(true),
      Effect.catchTag("WebPushSendError", (error) => {
        const { statusCode } = error;
        if (statusCode === 404 || statusCode === 410) {
          return db.userWebPushSubscription.deleteMany({ where: { id: subscription.id } }).pipe(
            Effect.tap(() =>
              Effect.logInfo("Pruned expired web push subscription", {
                statusCode,
                subscriptionId: subscription.id,
              }),
            ),
            Effect.as(false),
          );
        }

        return reportWebPushError({
          error,
          message: "Web push delivery failed",
          context: {
            statusCode: statusCode ?? "unknown",
            subscriptionId: subscription.id,
          },
        }).pipe(Effect.as(false));
      }),
      Effect.catchAllCause((cause) =>
        reportWebPushError({
          error: Cause.squash(cause),
          message: "Web push delivery failed unexpectedly",
          context: { subscriptionId: subscription.id },
        }).pipe(Effect.as(false)),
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
  (deliveries: ReadonlyArray<NotificationDeliveryEncoded>) =>
    Effect.gen(function* () {
      if (deliveries.length === 0) return;

      const db = yield* PrismaService;

      const members = yield* db.member.findMany({
        where: {
          id: {
            in: pipe(
              deliveries,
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

      const webPushDeliveries = yield* Effect.forEach(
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

            const memberDeliveries = pipe(
              deliveries,
              Array.filter(({ memberId }) => memberId === member.id),
            );

            return yield* Effect.forEach(memberDeliveries, (delivery) =>
              Effect.try(() =>
                serializeWebPushPayload({ delivery, dismissedNotificationIds }),
              ).pipe(
                Effect.flatMap((payload) =>
                  Option.match(Option.fromNullable(payload), {
                    onNone: () =>
                      reportWebPushError({
                        error: new Error("Web push payload exceeds the plaintext size limit"),
                        message: "Failed to fit web push payload",
                        context: { notificationId: delivery.id },
                      }).pipe(Effect.as(Array.empty<WebPushDelivery>())),
                    onSome: (serializedPayload) =>
                      Effect.succeed(
                        pipe(
                          member.user.userWebPushSubscriptions,
                          Array.map((subscription) => ({
                            delivery,
                            userId: member.user.id,
                            payload: serializedPayload,
                            subscription,
                          })),
                        ),
                      ),
                  }),
                ),
                Effect.catchAllCause((cause) =>
                  reportWebPushError({
                    error: Cause.squash(cause),
                    message: "Failed to serialize web push payload",
                    context: { notificationId: delivery.id },
                  }).pipe(Effect.as(Array.empty<WebPushDelivery>())),
                ),
              ),
            ).pipe(Effect.map(Array.flatten));
          }),
        { concurrency: 10 },
      ).pipe(Effect.map(Array.flatten));

      const accepted = yield* Effect.forEach(
        webPushDeliveries,
        (candidate) =>
          deliverWebPush(candidate).pipe(
            Effect.map((sent) => (sent ? Option.some(candidate) : Option.none())),
          ),
        { concurrency: 10 },
      );
      const acceptedNotifications = pipe(
        accepted,
        Array.getSomes,
        Array.dedupeWith(
          (left, right) => left.delivery.id === right.delivery.id && left.userId === right.userId,
        ),
      );
      yield* Effect.forEach(
        acceptedNotifications,
        ({ delivery, userId }) => captureSentNotification({ delivery, userId }),
        { discard: true },
      );
    }).pipe(
      Effect.catchAllCause((cause) =>
        reportWebPushError({
          error: Cause.squash(cause),
          message: "Failed to prepare web push notification deliveries",
          context: { notificationCount: deliveries.length },
        }),
      ),
    ),
);
