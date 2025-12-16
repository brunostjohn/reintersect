import { messageClientMutators } from "../client";
import { isCuid } from "@paralleldrive/cuid2";
import { defineServerEffectMutator } from "../effect/server";
import { type } from "arktype";
import { Effect } from "effect";

export const messageServerMutators = {
  create: defineServerEffectMutator(
    type({
      content: "unknown.any",
      toMemberId: "string",
      id: "string",
    }),
    Effect.fn("message.create.server")(function* ({
      args: { content, toMemberId, id },
      ctx: { memberId, ...restCtx },
    }) {
      if (!(yield* Effect.sync(() => isCuid(id))))
        return yield* Effect.fail(new Error("Invalid message id"));

      yield* messageClientMutators.create.effect({
        args: { content, toMemberId, id },
        ctx: { memberId, ...restCtx },
      });
    })
  ),
};
