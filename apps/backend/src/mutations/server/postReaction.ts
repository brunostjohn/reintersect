import { assertCuid } from "@reintersect/effect/utils";
import { Effect, Schema } from "effect";
import { postReactionClientMutators } from "@/mutations/client/postReaction";
import { defineServerEffectMutator } from "@/zero/effect/server";

export const postReactionServerMutators = {
  create: defineServerEffectMutator(
    Schema.Struct({
      emoji: Schema.String,
      postId: Schema.String,
      id: Schema.String,
    }),
    Effect.fn("postReaction.create.server")(function* ({
      args: { emoji, postId, id },
      ctx: { memberId, ...restCtx },
    }) {
      yield* assertCuid(id);

      yield* postReactionClientMutators.create.effect({
        args: { emoji, postId, id },
        ctx: { memberId, ...restCtx },
      });
    }),
  ),
};
