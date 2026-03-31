import { TransactionService } from "@reintersect/effect/clientServices";
import { Effect, Option, Schema } from "effect";
import { builder } from "@/zero/builder";
import { defineEffectMutator } from "@/zero/effect/client";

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

      yield* tx.mutate.notification.update({ id, isRead });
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
