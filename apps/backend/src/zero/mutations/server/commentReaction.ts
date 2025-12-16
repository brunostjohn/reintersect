import { defineServerEffectMutator } from "../effect/server";
import { type } from "arktype";
import { Effect } from "effect";
import { assertCuid } from "@/effects";
import { commentReactionClientMutators } from "../client";

export const commentReactionServerMutators = {
  create: defineServerEffectMutator(
    type({
      emoji: "string",
      commentId: "string",
      id: "string",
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
    })
  ),
};
