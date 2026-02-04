import { assertCuid } from "@/effectUtils";
import { type } from "arktype";
import { Effect } from "effect";
import { messageReactionClientMutators } from "../client";
import { defineServerEffectMutator } from "@/zero/effect/server";

export const messageReactionServerMutators = {
  create: defineServerEffectMutator(
    type({
      emoji: "string",
      messageId: "string",
      id: "string",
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
