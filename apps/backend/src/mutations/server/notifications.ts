import { BackgroundJobs } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { NotificationKeySchema } from "@reintersect/effect/schema";
import { defer } from "@reintersect/effect/utils";
import { notificationsClientMutators } from "@reintersect/zero/mutations";
import { Array, Effect, pipe, Schema } from "effect";
import { defineServerEffectMutator } from "#zero/effect/server";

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
      const schedule = yield* BackgroundJobs;

      const notificationIds = yield* notificationsClientMutators.markReadByReadKey.effect({
        args: { readKey },
        ctx,
      });

      yield* schedule("queue-push-notification-dismissals", {
        payload: {
          userId: ctx.userId,
          ids: notificationIds,
        },
      }).pipe(
        defer,
        Effect.when(() => notificationIds.length > 0),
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
