import { Cuid2Schema } from "@reintersect/effect/schema";
import { Effect, Schema } from "effect";
import { postReactionClientMutators } from "@/mutations/client/postReaction";
import { defineServerEffectMutator } from "@/zero/effect/server";

export const postReactionServerMutators = {
  create: defineServerEffectMutator(
    Schema.Struct({
      emoji: Schema.String,
      postId: Schema.String,
      id: Cuid2Schema,
    }),
    Effect.fn("postReaction.create.server")(function* ({
      args: { emoji, postId, id },
      ctx: { memberId, ...restCtx },
    }) {
      yield* postReactionClientMutators.create.effect({
        args: { emoji, postId, id },
        ctx: { memberId, ...restCtx },
      });
    }),
  ),
};
