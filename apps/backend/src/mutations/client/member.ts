import { Effect, Option } from "effect";
import { type } from "arktype";

import { builder } from "@/zero";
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

      // Trim all string fields
      const trimmedFirstName = firstName?.trim();
      const trimmedLastName = lastName?.trim();
      const trimmedSubtitle = subtitle?.trim();

      if (trimmedFirstName !== undefined || trimmedLastName !== undefined) {
        // Fetch current user to get existing names for computing full name
        const currentUser = yield* tx
          .run(builder.user.where("id", "=", userId).one())
          .pipe(Effect.andThen(Option.fromNullable));

        // Compute the new full name
        const effectiveFirstName = trimmedFirstName ?? currentUser.firstName ?? "";
        const effectiveLastName = trimmedLastName ?? currentUser.lastName ?? "";
        const name = `${effectiveFirstName} ${effectiveLastName}`.trim();

        yield* tx.mutate.user.update({
          id: userId,
          firstName: trimmedFirstName,
          lastName: trimmedLastName,
          name,
        });
      }

      if (trimmedSubtitle !== undefined) {
        yield* tx.mutate.member.update({
          id: memberId,
          subtitle: trimmedSubtitle,
        });
      }
    }),
  ),
};
