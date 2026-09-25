import type { OpenNotificationEpisode } from "./notificationEpisode";
import type { Notification } from "./types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option, pipe } from "effect";
import { notificationContentFields } from "./notificationContent";
import { decodeNotificationEpisode } from "./notificationEpisode";

interface FindOpenNotificationEpisodeOptions {
  groupId: string;
  memberId: string;
  notificationId: string;
  notificationType: string;
}

interface UpdateNotificationEpisodeOptions {
  episode: OpenNotificationEpisode;
  notification: Notification;
}

export const findOpenNotificationEpisode = Effect.fn("notifications.findOpenEpisode")(function* ({
  groupId,
  memberId,
  notificationId,
  notificationType,
}: FindOpenNotificationEpisodeOptions) {
  const db = yield* PrismaService;

  const row = yield* db.notification.findFirst({
    where: {
      activeEpisodeGroupId: groupId,
      id: notificationId,
      isArchived: false,
      isRead: false,
      memberId,
      notificationType,
    },
    select: {
      body: true,
      data: true,
      id: true,
      memberId: true,
      updatedAt: true,
    },
  });

  return yield* pipe(
    Option.fromNullable(row),
    Option.match({
      onNone: () => Effect.succeed(Option.none<OpenNotificationEpisode>()),
      onSome: (episode) => decodeNotificationEpisode(episode).pipe(Effect.map(Option.some)),
    }),
  );
});

export const updateNotificationEpisode = Effect.fn("notifications.updateEpisode")(function* ({
  episode,
  notification,
}: UpdateNotificationEpisodeOptions) {
  const db = yield* PrismaService;

  return pipe(
    yield* db.notification.updateManyAndReturn({
      where: {
        id: episode.id,
        isArchived: false,
        isRead: false,
        memberId: episode.memberId,
        updatedAt: episode.updatedAt,
      },
      data: notificationContentFields(notification),
    }),
    Array.head,
  );
});
