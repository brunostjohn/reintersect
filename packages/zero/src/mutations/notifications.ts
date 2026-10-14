import type { SessionCtx } from "#helpers/index";
import { TransactionService } from "@reintersect/effect/clientServices";
import { type NotificationKey, NotificationKeySchema } from "@reintersect/effect/schema";
import { Array, Clock, Effect, Option, pipe, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { clearActivityOnConversationOpen } from "#mutations/activityItem";
import { markChatConversationOpened } from "#mutations/postSubscriberRead";

interface MarkNotificationsReadByReadKeyOptions {
  ctx: SessionCtx;
  readKey: NotificationKey;
}

export const markNotificationsReadByReadKey = Effect.fn("notifications.markReadByReadKey.client")(
  function* ({ ctx, readKey }: MarkNotificationsReadByReadKeyOptions) {
    const tx = yield* TransactionService;
    const readAt = yield* Clock.currentTimeMillis;

    const notifications = yield* tx.run(
      builder.notification
        .where("memberId", "=", ctx.memberId)
        .where("isRead", "=", false)
        .where("isArchived", "=", false)
        .where("isSnoozed", "=", false),
    );
    const matchingNotifications = pipe(
      notifications,
      Array.filter((notification) => notification.readKeys.includes(readKey)),
      Array.map(({ id }) => ({ id, isRead: true, readAt, activeEpisodeGroupId: null })),
    );

    yield* tx.mutate.notification
      .updateMany(matchingNotifications)
      .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(matchingNotifications)));

    return pipe(
      matchingNotifications,
      Array.map(({ id }) => id),
    );
  },
);

interface MarkNotificationsReadByDeleteKeyOptions {
  ctx: SessionCtx;
  deleteKey: NotificationKey;
}

export const markNotificationsReadByDeleteKey = Effect.fn(
  "notifications.markReadByDeleteKey.client",
)(function* ({ ctx, deleteKey }: MarkNotificationsReadByDeleteKeyOptions) {
  const tx = yield* TransactionService;
  const readAt = yield* Clock.currentTimeMillis;

  const notifications = yield* tx.run(
    builder.notification
      .where("memberId", "=", ctx.memberId)
      .where("isRead", "=", false)
      .where("isArchived", "=", false)
      .where("isSnoozed", "=", false),
  );
  const matchingNotifications = pipe(
    notifications,
    Array.filter((notification) => notification.deleteKeys.includes(deleteKey)),
    Array.map(({ id }) => ({ id, isRead: true, readAt, activeEpisodeGroupId: null })),
  );

  yield* tx.mutate.notification
    .updateMany(matchingNotifications)
    .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(matchingNotifications)));

  return pipe(
    matchingNotifications,
    Array.map(({ id }) => id),
  );
});

interface DeleteNotificationsByDeleteKeyOptions {
  ctx: SessionCtx;
  deleteKey: NotificationKey;
}

export const deleteNotificationsByDeleteKey = Effect.fn("notifications.deleteByDeleteKey.client")(
  function* ({ ctx, deleteKey }: DeleteNotificationsByDeleteKeyOptions) {
    const tx = yield* TransactionService;

    const notifications = yield* tx.run(builder.notification.where("memberId", "=", ctx.memberId));
    const deletedIds = pipe(
      notifications,
      Array.filter((notification) => notification.deleteKeys.includes(deleteKey)),
      Array.map(({ id }) => id),
    );

    yield* Effect.forEach(deletedIds, (id) => tx.mutate.notification.delete({ id }), {
      discard: true,
    });

    return deletedIds;
  },
);

export const notificationsClientMutators = {
  changeReadStatus: defineEffectMutator(
    Schema.Struct({
      id: Schema.String,
      isRead: Schema.Boolean,
    }),
    Effect.fn("notifications.changeReadStatus.client")(function* ({
      args: { id, isRead },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;

      const notification = yield* tx
        .run(builder.notification.where("id", "=", id).where("memberId", "=", memberId).one())
        .pipe(Effect.andThen(Option.fromNullable));

      const readAt = isRead ? yield* Clock.currentTimeMillis : null;

      yield* tx.mutate.notification.update({
        id,
        isRead,
        readAt,
        activeEpisodeGroupId: isRead ? null : notification.activeEpisodeGroupId,
      });
    }),
  ),
  markReadByReadKey: defineEffectMutator(
    Schema.Struct({
      readKey: NotificationKeySchema,
    }),
    Effect.fn("notifications.markReadByReadKey.clientMutator")(function* ({
      args: { readKey },
      ctx,
    }) {
      const read = yield* markNotificationsReadByReadKey({ ctx, readKey });

      yield* clearActivityOnConversationOpen({ memberId: ctx.memberId, readKey });
      yield* markChatConversationOpened({ ctx, readKey });

      return read;
    }),
  ),
  markReadByDeleteKey: defineEffectMutator(
    Schema.Struct({
      deleteKey: NotificationKeySchema,
    }),
    Effect.fn("notifications.markReadByDeleteKey.clientMutator")(({ args: { deleteKey }, ctx }) =>
      markNotificationsReadByDeleteKey({ ctx, deleteKey }),
    ),
  ),
  deleteByDeleteKey: defineEffectMutator(
    Schema.Struct({
      deleteKey: NotificationKeySchema,
    }),
    Effect.fn("notifications.deleteByDeleteKey.clientMutator")(function* ({
      args: { deleteKey },
      ctx,
    }) {
      yield* deleteNotificationsByDeleteKey({ ctx, deleteKey });
    }),
  ),
  changeArchivedStatus: defineEffectMutator(
    Schema.Struct({
      id: Schema.String,
      isArchived: Schema.Boolean,
    }),
    Effect.fn("notifications.changeArchivedStatus.client")(function* ({
      args: { id, isArchived },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;

      const notification = yield* tx
        .run(builder.notification.where("id", "=", id).where("memberId", "=", memberId).one())
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.notification.update({
        id,
        isArchived,
        activeEpisodeGroupId: isArchived ? null : notification.activeEpisodeGroupId,
      });
    }),
  ),
};
