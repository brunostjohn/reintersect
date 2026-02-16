import { Effect } from "effect";
import { type } from "arktype";

import { defineEffectMutator } from "@/zero/effect/client";
import { TransactionService } from "@/zero/effect/txnService";

export const memberClientMutators = {
  updateProfile: defineEffectMutator(
    type({
      firstName: "string?",
      lastName: "string?",
      subtitle: "string?",
    }),
    Effect.fn("member.updateProfile.client")(function* ({
      args: { firstName, lastName, subtitle },
      ctx: { memberId, userId },
    }) {
      const tx = yield* TransactionService;

      if (firstName || lastName) {
        yield* tx.mutate.user.update({
          id: userId,
          firstName,
          lastName,
        });
      }

      if (subtitle) {
        yield* tx.mutate.member.update({
          id: memberId,
          subtitle,
        });
      }
    }),
  ),
};
