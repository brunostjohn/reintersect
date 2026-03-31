import { assertCuid } from "@reintersect/effect/utils";
import { Effect, Schema } from "effect";
import { commentReactionClientMutators } from "@/mutations/client/commentReaction";
import { defineServerEffectMutator } from "@/zero/effect/server";

export const commentReactionServerMutators = {
  create: defineServerEffectMutator(
    Schema.Struct({
      emoji: Schema.String,
      commentId: Schema.String,
      id: Schema.String,
    }),
    Effect.fn("commentReaction.create.server")(function* ({
      args: { emoji, commentId, id },
      ctx: { memberId, ...restCtx },
    }) {
      yield* assertCuid(id);

      yield* commentReactionClientMutators.create.effect({
        args: { emoji, commentId, id },
        ctx: { memberId, ...restCtx },
      });
    }),
  ),
};
