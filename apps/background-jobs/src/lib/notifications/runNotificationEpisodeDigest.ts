import type { NotificationEncoded } from "@reintersect/effect/schema";
import type { LayersProvidedByMainLive } from "#layers";
import type { OpenNotificationEpisode } from "./notificationEpisode";
import type {
  NotificationEpisodeSchedule,
  NotificationEpisodeTiming,
} from "./notificationEpisodeDelivery";
import type { NotificationEpisodeWindow } from "./notificationEpisodeWindow";
import type { Notification, NotificationEpisodeFollowUp } from "./types";
import { Clock, Effect, Option } from "effect";
import { NO_ACTIVITY_PUSHES } from "./activityPush";
import {
  NotificationEpisodeChangedError,
  RECONCILE_NOTIFICATION_EPISODE_SCHEDULE,
} from "./notificationEpisode";
import {
  completeNotificationEpisodeDigestWindow,
  deliverNotificationEpisodes,
  scheduleNotificationEpisodeDigests,
  timingForNotificationEpisode,
} from "./notificationEpisodeDelivery";
import {
  findOpenNotificationEpisode,
  updateNotificationEpisode,
} from "./notificationEpisodePersistence";
import {
  deleteNotificationEpisodeWindow,
  readNotificationEpisodeWindow,
} from "./notificationEpisodeWindow";
import { runNotificationFollowUp } from "./util";

export interface CreateEpisodeDigestContentOptions<Payload> {
  current: OpenNotificationEpisode;
  payload: Payload;
  throughActivityId: string;
}

interface RunNotificationEpisodeDigestOptions<Payload, AfterCreateDependencies> {
  afterCreate?: NotificationEpisodeFollowUp<Payload, AfterCreateDependencies>;
  createDigested: (
    options: CreateEpisodeDigestContentOptions<Payload>,
  ) => Effect.Effect<Notification | undefined, unknown, LayersProvidedByMainLive>;
  deadlineAt: number;
  filterAlertRecipients?: (
    memberIds: string[],
    payload: Payload,
  ) => Effect.Effect<string[], unknown, LayersProvidedByMainLive>;
  groupId: string;
  memberId: string;
  notificationId: string;
  notificationType: string;
  payload: Payload;
  schedule: NotificationEpisodeSchedule;
}

interface DigestNotificationEpisodeWindowOptions<Payload, AfterCreateDependencies>
  extends RunNotificationEpisodeDigestOptions<Payload, AfterCreateDependencies> {
  window: NotificationEpisodeWindow;
}

const completeDigestWindow = <Payload, AfterCreateDependencies>(
  context: DigestNotificationEpisodeWindowOptions<Payload, AfterCreateDependencies>,
  timing: NotificationEpisodeTiming,
) =>
  completeNotificationEpisodeDigestWindow({
    groupId: context.groupId,
    memberId: context.memberId,
    notificationType: context.notificationType,
    payload: context.payload,
    timing,
    window: { ...context.window, memberId: context.memberId },
  });

const deliverUpdatedEpisode = Effect.fn("notifications.deliverUpdatedEpisode")(function* <
  Payload,
  AfterCreateDependencies,
>(
  context: DigestNotificationEpisodeWindowOptions<Payload, AfterCreateDependencies>,
  notification: NotificationEncoded,
) {
  const alertMemberIds = context.filterAlertRecipients
    ? yield* context.filterAlertRecipients([context.memberId], context.payload)
    : [context.memberId];

  yield* deliverNotificationEpisodes({
    notifications: [notification],
    alertMemberIds,
    pushPolicy: NO_ACTIVITY_PUSHES,
  });
});

const digestNotificationEpisodeWindow = Effect.fn("notifications.digestEpisodeWindow")(function* <
  Payload,
  AfterCreateDependencies,
>(context: DigestNotificationEpisodeWindowOptions<Payload, AfterCreateDependencies>) {
  const episode = yield* findOpenNotificationEpisode({
    groupId: context.groupId,
    memberId: context.memberId,
    notificationId: context.notificationId,
    notificationType: context.notificationType,
  });
  if (Option.isNone(episode)) {
    yield* deleteNotificationEpisodeWindow(context.notificationId);
    return;
  }

  const current = episode.value;
  if (current.throughActivityId >= context.window.throughActivityId) {
    yield* completeDigestWindow(context, timingForNotificationEpisode(context.schedule, current));
    return;
  }

  const notification = yield* context.createDigested({
    current,
    payload: context.payload,
    throughActivityId: context.window.throughActivityId,
  });
  if (!notification) {
    yield* completeDigestWindow(context, timingForNotificationEpisode(context.schedule, current));
    return;
  }

  const updated = yield* updateNotificationEpisode({ episode: current, notification });
  if (Option.isSome(updated)) {
    yield* runNotificationFollowUp({
      afterCreate: context.afterCreate,
      context: {
        firstActivityId: current.firstActivityId,
        groupId: context.groupId,
        throughActivityId: context.window.throughActivityId,
      },
      notificationType: context.notificationType,
      payload: context.payload,
      rows: [{ id: current.id, memberId: current.memberId }],
    });
    yield* completeDigestWindow(context, context.schedule.subsequent);
    yield* deliverUpdatedEpisode(context, updated.value).pipe(
      Effect.when(() => context.schedule.alertOnUpdate),
    );
    return;
  }

  const latest = yield* findOpenNotificationEpisode({
    groupId: context.groupId,
    memberId: context.memberId,
    notificationId: context.notificationId,
    notificationType: context.notificationType,
  });
  if (Option.isNone(latest)) {
    yield* deleteNotificationEpisodeWindow(context.notificationId);
    return;
  }
  if (latest.value.throughActivityId >= context.window.throughActivityId) {
    yield* completeDigestWindow(
      context,
      timingForNotificationEpisode(context.schedule, latest.value),
    );
    return;
  }

  return yield* new NotificationEpisodeChangedError({
    notificationId: context.notificationId,
  });
});

export const runNotificationEpisodeDigest = Effect.fn("notifications.runEpisodeDigest")(function* <
  Payload,
  AfterCreateDependencies,
>(context: RunNotificationEpisodeDigestOptions<Payload, AfterCreateDependencies>) {
  const pendingWindow = yield* readNotificationEpisodeWindow(context.notificationId);
  if (Option.isNone(pendingWindow)) return;

  const window = pendingWindow.value;
  if (window.deadlineAt !== context.deadlineAt) {
    yield* scheduleNotificationEpisodeDigests({
      groupId: context.groupId,
      notificationType: context.notificationType,
      payload: context.payload,
      windows: [{ ...window, memberId: context.memberId }],
    });
    return;
  }

  const now = yield* Clock.currentTimeMillis;
  if (now < window.deadlineAt) return;

  yield* digestNotificationEpisodeWindow({ ...context, window }).pipe(
    Effect.retry({
      schedule: RECONCILE_NOTIFICATION_EPISODE_SCHEDULE,
      while: (error) => error instanceof NotificationEpisodeChangedError,
    }),
  );
});
