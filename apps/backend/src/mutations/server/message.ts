import { messageClientMutators } from "@/mutations/client";
import { defineServerEffectMutator } from "@/zero/effect/server";
import { type } from "arktype";
import { Effect } from "effect";
import { assertCuid } from "@/effectUtils";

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
      yield* assertCuid(id);

      yield* messageClientMutators.create.effect({
        args: { content, toMemberId, id },
        ctx: { memberId, ...restCtx },
      });
    }),
  ),
};
