import { Effect, Option } from "effect";
import { TransactionService } from "../effect/txnService";
import { defineEffectMutator } from "../effect/client";
import { type } from "arktype";
import { builder } from "../../";
import { NotAllowedException } from "../effect/errors";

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

      const { deactivated } = yield* tx
        .run(builder.member.where("id", "=", toMemberId).one())
        .pipe(Effect.andThen(Option.fromNullable));
      if (deactivated) {
        return yield* Effect.fail(
          new NotAllowedException({ message: "You are not allowed to message this member" })
        );
      }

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
