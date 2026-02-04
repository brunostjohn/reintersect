import { defineEffectMutator } from "@/zero/effect/client";
import { type } from "arktype";
import { Effect, Option } from "effect";
import { TransactionService } from "@/zero/effect/txnService";
import { builder } from "@/zero";
import { AlreadyExistsException } from "@/zero/effect/errors";

export const messageReactionClientMutators = {
  create: defineEffectMutator(
    type({
      emoji: "string",
      messageId: "string",
      id: "string",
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
                    .whereExists("user", (q) =>
                      q.where("firstName", "!=", "null").where("lastName", "!=", "null"),
                    ),
                ),
                exists("toMember", (q) =>
                  q
                    .where("id", "=", memberId)
                    .where("deactivated", "=", false)
                    .whereExists("user", (q) =>
                      q.where("firstName", "!=", "null").where("lastName", "!=", "null"),
                    ),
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
        memberId: memberId,
        messageId,
        emoji,
      });
    }),
  ),
  delete: defineEffectMutator(
    type({
      emoji: "string",
      messageId: "string",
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
                    .whereExists("user", (q) =>
                      q.where("firstName", "!=", "null").where("lastName", "!=", "null"),
                    ),
                ),
                exists("toMember", (q) =>
                  q
                    .where("id", "=", memberId)
                    .where("deactivated", "=", false)
                    .whereExists("user", (q) =>
                      q.where("firstName", "!=", "null").where("lastName", "!=", "null"),
                    ),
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
