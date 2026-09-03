import type { NotificationEncoded } from "@reintersect/effect/schema";
import type { LayersProvidedByMainLive } from "#layers";
import type { OpenNotificationEpisode } from "./notificationEpisode";
import type {
  NotificationEpisodeSchedule,
  NotificationEpisodeTiming,
} from "./notificationEpisodeDelivery";
import type { NotificationEpisodeWindow } from "./notificationEpisodeWindow";
import type { Notification } from "./types";
import { Clock, Effect, Option } from "effect";
import { NotificationEpisodeChangedError } from "./notificationEpisode";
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

export interface CreateEpisodeDigestContentOptions<Payload> {
  current: OpenNotificationEpisode;
  payload: Payload;
  throughActivityId: string;
}

interface RunNotificationEpisodeDigestOptions<Payload> {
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

interface DigestNotificationEpisodeWindowOptions<Payload>
  extends RunNotificationEpisodeDigestOptions<Payload> {
  window: NotificationEpisodeWindow;
}

const completeDigestWindow = <Payload>(
  context: DigestNotificationEpisodeWindowOptions<Payload>,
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

const deliverUpdatedEpisode = Effect.fn("notifications.deliverUpdatedEpisode")(function* <Payload>(
  context: DigestNotificationEpisodeWindowOptions<Payload>,
  notification: NotificationEncoded,
) {
  const alertMemberIds = context.filterAlertRecipients
    ? yield* context.filterAlertRecipients([context.memberId], context.payload)
    : [context.memberId];

  yield* deliverNotificationEpisodes([notification], alertMemberIds);
});

const digestNotificationEpisodeWindow = Effect.fn("notifications.digestEpisodeWindow")(function* <
  Payload,
>(context: DigestNotificationEpisodeWindowOptions<Payload>) {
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
    yield* completeDigestWindow(context, context.schedule.subsequent);
    yield* deliverUpdatedEpisode(context, updated.value);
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
>(context: RunNotificationEpisodeDigestOptions<Payload>) {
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

  yield* digestNotificationEpisodeWindow({ ...context, window });
});
