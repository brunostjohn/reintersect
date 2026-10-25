import { TransactionService } from "@reintersect/effect/clientServices";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { AlreadyExistsException } from "#effect/errors";
import { findLockedAccessibleMessage } from "#mutations/lockedEntities";
import { rejectStagedMessage } from "#mutations/stagedMessages";

export const messageReactionClientMutators = {
  create: defineEffectMutator(
    Schema.Struct({
      emoji: Schema.String,
      messageId: Schema.String,
      id: Schema.String,
      createdAt: Schema.Int,
    }),
    Effect.fn("messageReaction.create.client")(function* ({
      args: { emoji, messageId, id, createdAt },
      ctx,
    }) {
      const tx = yield* TransactionService;

      const message = yield* findLockedAccessibleMessage({ messageId, ctx });

      yield* rejectStagedMessage(message);

      const reaction = yield* tx
        .run(
          builder.memberChatMessageReaction
            .where("messageId", "=", messageId)
            .where("emoji", "=", emoji)
            .where("memberId", "=", ctx.memberId)
            .one(),
        )
        .pipe(Effect.map(Option.fromNullable));

      if (reaction.pipe(Option.isSome))
        return yield* new AlreadyExistsException({
          message: "Reaction already exists",
          entityName: "messageReaction",
        });

      yield* tx.mutate.memberChatMessageReaction.insert({
        id,
        createdAt,
        updatedAt: createdAt,
        memberId: ctx.memberId,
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
    Effect.fn("messageReaction.delete.client")(function* ({ args: { emoji, messageId }, ctx }) {
      const tx = yield* TransactionService;

      yield* findLockedAccessibleMessage({ messageId, ctx });

      const reaction = yield* tx
        .run(
          builder.memberChatMessageReaction
            .where("messageId", "=", messageId)
            .where("emoji", "=", emoji)
            .where("memberId", "=", ctx.memberId)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.memberChatMessageReaction.delete({
        id: reaction.id,
      });
    }),
  ),
  deleteAgent: defineEffectMutator(
    Schema.Struct({
      emoji: Schema.String,
      messageId: Schema.String,
    }),
    Effect.fn("messageReaction.deleteAgent.client")(function* ({
      args: { emoji, messageId },
      ctx,
    }) {
      const tx = yield* TransactionService;

      yield* findLockedAccessibleMessage({ messageId, ctx });

      const reaction = yield* tx
        .run(
          builder.dmAgentReaction
            .where("messageId", "=", messageId)
            .where("actorId", "=", CIRCLE_AGENT_ACTOR_ID)
            .where("emoji", "=", emoji)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.dmAgentReaction.delete({ id: reaction.id });
    }),
  ),
};
