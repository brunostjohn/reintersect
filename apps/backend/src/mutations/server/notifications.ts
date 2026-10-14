import { BackgroundJobs } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { NotificationKeySchema } from "@reintersect/effect/schema";
import { defer } from "@reintersect/effect/utils";
import {
  clearActivityOnConversationOpen,
  markChatConversationOpened,
  notificationsClientMutators,
} from "@reintersect/zero/mutations";
import { Array, Clock, Effect, pipe, Schema } from "effect";
import { defineServerEffectMutator } from "#zero/effect/server";

interface SchedulePushNotificationDismissalsOptions {
  ids: string[];
  userId: string;
}

export const schedulePushNotificationDismissals = Effect.fn("notifications.schedulePushDismissals")(
  function* ({ ids, userId }: SchedulePushNotificationDismissalsOptions) {
    if (ids.length === 0) return;

    const schedule = yield* BackgroundJobs;

    yield* schedule("queue-push-notification-dismissals", {
      payload: { ids, userId },
    }).pipe(defer);
  },
);

export const notificationsServerMutators = {
  changeReadStatus: defineServerEffectMutator(
    Schema.Struct({
      id: Schema.String,
      isRead: Schema.Boolean,
    }),
    Effect.fn("notifications.changeReadStatus.server")(function* ({ args, ctx }) {
      const schedule = yield* BackgroundJobs;

      yield* notificationsClientMutators.changeReadStatus.effect({ args, ctx });

      yield* schedule("queue-push-notification-dismissals", {
        payload: { userId: ctx.userId, ids: [args.id] },
      }).pipe(
        defer,
        Effect.when(() => args.isRead),
      );
    }),
  ),
  markReadByReadKey: defineServerEffectMutator(
    Schema.Struct({
      readKey: NotificationKeySchema,
    }),
    Effect.fn("notifications.markReadByReadKey.server")(function* ({ args: { readKey }, ctx }) {
      const db = yield* PrismaService;
      const schedule = yield* BackgroundJobs;

      const now = yield* Clock.currentTimeMillis;

      const notifications = yield* db.notification.updateManyAndReturn({
        where: {
          memberId: ctx.memberId,
          isRead: false,
          isArchived: false,
          isSnoozed: false,
          readKeys: { has: readKey },
        },
        data: {
          activeEpisodeGroupId: null,
          isRead: true,
          readAt: new Date(now),
        },
        select: { id: true },
      });

      yield* clearActivityOnConversationOpen({ memberId: ctx.memberId, readKey });
      yield* markChatConversationOpened({ ctx, readKey });
      yield* schedule("queue-push-notification-dismissals", {
        payload: {
          userId: ctx.userId,
          ids: pipe(
            notifications,
            Array.map(({ id }) => id),
          ),
        },
      }).pipe(
        defer,
        Effect.when(() => notifications.length > 0),
      );
    }),
  ),
  markReadByDeleteKey: defineServerEffectMutator(
    Schema.Struct({
      deleteKey: NotificationKeySchema,
    }),
    Effect.fn("notifications.markReadByDeleteKey.server")(function* ({ args: { deleteKey }, ctx }) {
      const db = yield* PrismaService;
      const schedule = yield* BackgroundJobs;

      const now = yield* Clock.currentTimeMillis;

      const notifications = yield* db.notification.updateManyAndReturn({
        where: {
          memberId: ctx.memberId,
          isRead: false,
          isArchived: false,
          isSnoozed: false,
          deleteKeys: { has: deleteKey },
        },
        data: {
          activeEpisodeGroupId: null,
          isRead: true,
          readAt: new Date(now),
        },
        select: { id: true },
      });

      yield* schedule("queue-push-notification-dismissals", {
        payload: {
          userId: ctx.userId,
          ids: pipe(
            notifications,
            Array.map(({ id }) => id),
          ),
        },
      }).pipe(
        defer,
        Effect.when(() => notifications.length > 0),
      );
    }),
  ),
  deleteByDeleteKey: defineServerEffectMutator(
    Schema.Struct({
      deleteKey: NotificationKeySchema,
    }),
    Effect.fn("notifications.deleteByDeleteKey.server")(function* ({ args: { deleteKey }, ctx }) {
      const db = yield* PrismaService;
      const schedule = yield* BackgroundJobs;

      const notifications = yield* db.notification.findMany({
        where: {
          memberId: ctx.memberId,
          deleteKeys: { has: deleteKey },
        },
        select: { id: true },
      });

      if (notifications.length === 0) return;

      const ids = pipe(
        notifications,
        Array.map(({ id }) => id),
      );

      yield* db.notification.deleteMany({ where: { id: { in: ids } } });

      yield* schedule("queue-push-notification-dismissals", {
        payload: { userId: ctx.userId, ids },
      }).pipe(defer);
    }),
  ),
  changeArchivedStatus: defineServerEffectMutator(
    Schema.Struct({
      id: Schema.String,
      isArchived: Schema.Boolean,
    }),
    Effect.fn("notifications.changeArchivedStatus.server")(function* ({ args, ctx }) {
      const schedule = yield* BackgroundJobs;

      yield* notificationsClientMutators.changeArchivedStatus.effect({ args, ctx });

      yield* schedule("queue-push-notification-dismissals", {
        payload: { userId: ctx.userId, ids: [args.id] },
      }).pipe(
        defer,
        Effect.when(() => args.isArchived),
      );
    }),
  ),
};
