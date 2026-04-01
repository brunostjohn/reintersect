import { assertCuid } from "@reintersect/effect/utils";
import { Effect, Schema } from "effect";
import { messageReactionClientMutators } from "@/mutations/client/messageReaction";
import { defineServerEffectMutator } from "@/zero/effect/server";

export const messageReactionServerMutators = {
  create: defineServerEffectMutator(
    Schema.Struct({
      emoji: Schema.String,
      messageId: Schema.String,
      id: Schema.String,
    }),
    Effect.fn("messageReaction.create.server")(function* ({
      args: { emoji, messageId, id },
      ctx: { memberId, ...restCtx },
    }) {
      yield* assertCuid(id);

      yield* messageReactionClientMutators.create.effect({
        args: { emoji, messageId, id },
        ctx: { memberId, ...restCtx },
      });
    }),
  ),
};
