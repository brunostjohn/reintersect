import { defineEffectMutator } from "../effect/client";
import { TransactionService } from "../effect/txnService";
import { Effect, Option } from "effect";
import { type } from "arktype";
import { builder } from "@/zero";

export const notificationsClientMutators = {
  changeReadStatus: defineEffectMutator(
    type({
      id: "string",
      isRead: "boolean",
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
    })
  ),
  changeArchivedStatus: defineEffectMutator(
    type({
      id: "string",
      isArchived: "boolean",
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
    })
  ),
};
