import { TransactionService } from "@reintersect/effect/clientServices";
import { Effect, Option, Schema } from "effect";
import { builder } from "@/zero/builder";
import { defineEffectMutator } from "@/zero/effect/client";
import { AlreadyExistsException } from "@/zero/effect/errors";
import { hasName } from "@/zero/helpers/user";

export const messageReactionClientMutators = {
  create: defineEffectMutator(
    Schema.Struct({
      emoji: Schema.String,
      messageId: Schema.String,
      id: Schema.String,
    }),
    Effect.fn("messageReaction.create.client")(function* ({
      args: { emoji, messageId, id },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;

      yield* tx
        .run(
          builder.memberChatMessage
            .where("id", "=", messageId)
            .where(({ or, exists }) =>
              or(
                exists("fromMember", (q) =>
                  q
                    .where("id", "=", memberId)
                    .where("deactivated", "=", false)
                    .whereExists("user", hasName),
                ),
                exists("toMember", (q) =>
                  q
                    .where("id", "=", memberId)
                    .where("deactivated", "=", false)
                    .whereExists("user", hasName),
                ),
              ),
            )
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      const reaction = yield* tx
        .run(
          builder.memberChatMessageReaction
            .where("messageId", "=", messageId)
            .where("emoji", "=", emoji)
            .where("memberId", "=", memberId)
            .one(),
        )
        .pipe(Effect.map(Option.fromNullable));

      if (reaction.pipe(Option.isSome))
        return yield* Effect.fail(
          new AlreadyExistsException({
            message: "Reaction already exists",
            entityName: "messageReaction",
          }),
        );

      yield* tx.mutate.memberChatMessageReaction.insert({
        id,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        memberId: memberId,
        messageId,
        emoji,
      });
    }),
  ),
  delete: defineEffectMutator(
    Schema.Struct({
      emoji: Schema.String,
      messageId: Schema.String,
    }),
    Effect.fn("messageReaction.delete.client")(function* ({
      args: { emoji, messageId },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;

      yield* tx
        .run(
          builder.memberChatMessage
            .where("id", "=", messageId)
            .where(({ or, exists }) =>
              or(
                exists("fromMember", (q) =>
                  q
                    .where("id", "=", memberId)
                    .where("deactivated", "=", false)
                    .whereExists("user", hasName),
                ),
                exists("toMember", (q) =>
                  q
                    .where("id", "=", memberId)
                    .where("deactivated", "=", false)
                    .whereExists("user", hasName),
                ),
              ),
            )
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      const reaction = yield* tx
        .run(
          builder.memberChatMessageReaction
            .where("messageId", "=", messageId)
            .where("emoji", "=", emoji)
            .where("memberId", "=", memberId)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.memberChatMessageReaction.delete({
        id: reaction.id,
      });
    }),
  ),
};
