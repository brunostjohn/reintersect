import type { NotificationEncoded } from "@reintersect/effect/schema";
import type { OpenNotificationEpisode } from "./notificationEpisode";
import type { ScheduledNotificationEpisodeWindow } from "./notificationEpisodeWindow";
import { createId } from "@paralleldrive/cuid2";
import { Array, Clock, type Duration, Effect, HashSet, Option, pipe } from "effect";
import { type NotificationQueueData, NotificationsOnWorker } from "#services/index";
import { sendExpoNotificationPushes } from "./expoPush";
import { resolveFocusedMembers } from "./focusedMembers";
import { completeNotificationEpisodeWindow } from "./notificationEpisodeWindow";
import { createNotificationDeliveries, publishNotifications } from "./util";
import { sendNewNotificationPushes } from "./webPush";

export interface NotificationEpisodeTiming {
  maximumDuration: Duration.Duration;
  quietPeriod: Duration.Duration;
}

export interface NotificationEpisodeSchedule {
  alertOnUpdate: boolean;
  initial: NotificationEpisodeTiming;
  subsequent: NotificationEpisodeTiming;
}

export const timingForNotificationEpisode = (
  schedule: NotificationEpisodeSchedule,
  episode: OpenNotificationEpisode,
) =>
  episode.firstActivityId === episode.throughActivityId ? schedule.initial : schedule.subsequent;

interface ScheduleNotificationEpisodeDigestsOptions {
  groupId: string;
  notificationType: string;
  payload: unknown;
  windows: ReadonlyArray<ScheduledNotificationEpisodeWindow>;
}

interface CompleteNotificationEpisodeDigestWindowOptions {
  groupId: string;
  memberId: string;
  notificationType: string;
  payload: unknown;
  timing: NotificationEpisodeTiming;
  window: ScheduledNotificationEpisodeWindow;
}

export const deliverNotificationEpisodes = Effect.fn("notifications.deliverEpisodeNotifications")(
  function* (
    notifications: ReadonlyArray<NotificationEncoded>,
    alertMemberIds: ReadonlyArray<string>,
  ) {
    const alertMemberIdSet = HashSet.fromIterable(alertMemberIds);
    const alertNotifications = pipe(
      notifications,
      Array.filter(({ memberId }) => HashSet.has(alertMemberIdSet, memberId)),
    );
    if (alertNotifications.length === 0) return;

    const deliveries = yield* createNotificationDeliveries(alertNotifications);
    yield* publishNotifications(deliveries);
    yield* sendNewNotificationPushes(deliveries);
    const suppressedMemberIds = yield* resolveFocusedMembers(deliveries);
    yield* sendExpoNotificationPushes(deliveries, { suppressedMemberIds });
  },
);

export const scheduleNotificationEpisodeDigests = Effect.fn("notifications.scheduleEpisodeDigests")(
  function* ({
    groupId,
    notificationType,
    payload,
    windows,
  }: ScheduleNotificationEpisodeDigestsOptions) {
    const queue = yield* NotificationsOnWorker;

    const timestamp = yield* Clock.currentTimeMillis;
    const jobId = `${notificationType}-digested`;

    yield* queue.addBulk(
      pipe(
        windows,
        Array.map((window) => ({
          name: `${jobId}-${window.notificationId}-${window.deadlineAt}`,
          data: {
            id: createId(),
            jobId,
            notificationId: jobId,
            timestamp,
            payload: {
              deadlineAt: window.deadlineAt,
              groupId,
              memberId: window.memberId,
              notificationId: window.notificationId,
              payload,
            },
          } satisfies NotificationQueueData,
          opts: {
            delay: Math.max(0, window.deadlineAt - timestamp),
            deduplication: { id: JSON.stringify([window.notificationId, window.deadlineAt]) },
          },
        })),
      ),
    );
  },
);

export const completeNotificationEpisodeDigestWindow = Effect.fn(
  "notifications.completeEpisodeDigestWindow",
)(function* ({
  groupId,
  memberId,
  notificationType,
  payload,
  timing,
  window,
}: CompleteNotificationEpisodeDigestWindowOptions) {
  const nextWindow = yield* completeNotificationEpisodeWindow({
    maximumDuration: timing.maximumDuration,
    quietPeriod: timing.quietPeriod,
    window,
  });
  if (Option.isNone(nextWindow)) return;

  yield* scheduleNotificationEpisodeDigests({
    groupId,
    notificationType,
    payload,
    windows: [{ ...nextWindow.value, memberId }],
  });
});
