import { Effect } from "effect";
import { TransactionService } from "../effect/txnService";
import { defineEffectMutator } from "../effect/client";
import { type } from "arktype";

export const messageClientMutators = {
  create: defineEffectMutator(
    type({
      content: "unknown.any",
      toMemberId: "string",
      id: "string",
    }),
    Effect.fn("message.create.client")(function* ({
      args: { content, toMemberId, id },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;

      yield* tx.mutate.memberChatMessage.insert({
        id,
        content,
        toMemberId,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        fromMemberId: memberId,
      });
    })
  ),
};
