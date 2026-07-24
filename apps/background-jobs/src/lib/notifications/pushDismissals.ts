import { Effect } from "effect";
import { tryRedis } from "./redis";

export const PUSH_NOTIFICATION_DISMISSAL_BATCH_SIZE = 16;
export const PUSH_NOTIFICATION_DISMISSAL_TTL_SECONDS = 7 * 24 * 60 * 60;

const pendingDismissalsKey = (userId: string) =>
  `reintersect::push-notification-dismissals::{${userId}}`;

export const queuePushNotificationDismissals = Effect.fn(
  "pushDismissals.queuePushNotificationDismissals",
)(function* (userId: string, notificationIds: ReadonlyArray<string>) {
  if (notificationIds.length === 0) {
    return;
  }

  const key = pendingDismissalsKey(userId);

  yield* tryRedis(async (redis) =>
    redis
      .multi()
      .sadd(key, ...notificationIds)
      .expire(key, PUSH_NOTIFICATION_DISMISSAL_TTL_SECONDS)
      .exec(),
  );
});

export const takePendingPushNotificationDismissals = Effect.fn(
  "pushDismissals.takePendingPushNotificationDismissals",
)((userId: string) =>
  tryRedis(async (redis) =>
    redis.spop(pendingDismissalsKey(userId), PUSH_NOTIFICATION_DISMISSAL_BATCH_SIZE),
  ),
);
