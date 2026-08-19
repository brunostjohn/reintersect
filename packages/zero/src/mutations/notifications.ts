import { TransactionService } from "@reintersect/effect/clientServices";
import { NotificationKeySchema } from "@reintersect/effect/schema";
import { Array, Clock, Effect, Option, pipe, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";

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

      yield* tx
        .run(builder.notification.where("id", "=", id).where("memberId", "=", memberId).one())
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.notification.update({ id, isRead, readAt: isRead ? Date.now() : null });
    }),
  ),
  markReadByReadKey: defineEffectMutator(
    Schema.Struct({
      readKey: NotificationKeySchema,
    }),
    Effect.fn("notifications.markReadByReadKey.client")(function* ({ args: { readKey }, ctx }) {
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
        Array.map(({ id }) => ({ id, isRead: true, readAt })),
      );

      if (matchingNotifications.length > 0) {
        yield* tx.mutate.notification.updateMany(matchingNotifications);
      }

      return pipe(
        matchingNotifications,
        Array.map(({ id }) => id),
      );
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

      yield* tx
        .run(builder.notification.where("id", "=", id).where("memberId", "=", memberId).one())
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.notification.update({ id, isArchived });
    }),
  ),
};
