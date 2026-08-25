import { TransactionService } from "@reintersect/effect/clientServices";
import { profileName } from "@reintersect/effect/clientUtils";
import { Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { InvalidArgumentException } from "#effect/errors";

export const memberClientMutators = {
  updateProfile: defineEffectMutator(
    Schema.Struct({
      firstName: Schema.optional(Schema.String),
      lastName: Schema.optional(Schema.String),
      subtitle: Schema.optional(Schema.String),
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

      if (trimmedFirstName !== undefined && trimmedFirstName.length === 0) {
        return yield* new InvalidArgumentException({
          argumentName: "firstName",
          message: "First name cannot be empty",
        });
      }
      if (trimmedLastName !== undefined && trimmedLastName.length === 0) {
        return yield* new InvalidArgumentException({
          argumentName: "lastName",
          message: "Last name cannot be empty",
        });
      }

      if (trimmedFirstName !== undefined || trimmedLastName !== undefined) {
        // Fetch current user to get existing names for computing full name
        const currentUser = yield* tx
          .run(builder.user.where("id", "=", userId).one())
          .pipe(Effect.andThen(Option.fromNullable));

        // Compute the new full name
        const effectiveFirstName = trimmedFirstName ?? currentUser.firstName ?? "";
        const effectiveLastName = trimmedLastName ?? currentUser.lastName ?? "";
        const name = profileName({
          firstName: effectiveFirstName,
          lastName: effectiveLastName,
        });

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
