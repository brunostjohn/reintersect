import { postReactionClientMutators } from "@/mutations/client";
import { defineServerEffectMutator } from "@/zero/effect/server";
import { type } from "arktype";
import { Effect } from "effect";
import { assertCuid } from "@/effectUtils";

export const postReactionServerMutators = {
  create: defineServerEffectMutator(
    type({
      emoji: "string",
      postId: "string",
      id: "string",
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
