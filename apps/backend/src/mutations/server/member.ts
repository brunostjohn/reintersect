import { TransactionService } from "@reintersect/effect/clientServices";
import { MeilisearchService, S3Service } from "@reintersect/effect/services";
import { assert } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { isActiveMemberByUserId } from "@reintersect/zero/helpers";
import { memberClientMutators } from "@reintersect/zero/mutations";
import { Effect, Option, Schema } from "effect";
import { defineServerEffectMutator } from "@/zero/effect/server";

export const memberServerMutators = {
  updateProfile: defineServerEffectMutator(
    Schema.Struct({
      firstName: Schema.optional(Schema.String),
      lastName: Schema.optional(Schema.String),
      subtitle: Schema.optional(Schema.String),
    }),
    Effect.fn("member.updateProfile.server")(function* ({
      args: { firstName, lastName, subtitle },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const meilisearch = yield* MeilisearchService;
      const { getFile } = yield* S3Service;

      const memberProfile = yield* tx
        .run(isActiveMemberByUserId(ctx)(builder.member).related("user").one())
        .pipe(Effect.andThen(Option.fromNullable));

      yield* assert(!!memberProfile.user, "User not found");
      yield* assert(!!memberProfile.user!.firstName, "User first name not found");
      yield* assert(!!memberProfile.user!.lastName, "User last name not found");

      // Trim input values
      const trimmedFirstName = firstName?.trim();
      const trimmedLastName = lastName?.trim();
      const trimmedSubtitle = subtitle?.trim();

      yield* memberClientMutators.updateProfile.effect({
        args: {
          firstName: trimmedFirstName,
          lastName: trimmedLastName,
          subtitle: trimmedSubtitle,
        },
        ctx,
      });

      // Compute the effective values for Meilisearch indexing
      const effectiveFirstName = trimmedFirstName ?? memberProfile.user!.firstName!;
      const effectiveLastName = trimmedLastName ?? memberProfile.user!.lastName!;
      const effectiveSubtitle = trimmedSubtitle ?? memberProfile.subtitle;
      const name = `${effectiveFirstName} ${effectiveLastName}`.trim();

      const task = yield* meilisearch.members.addDocument({
        id: memberProfile.id,
        userId: memberProfile.user!.id,
        firstName: effectiveFirstName,
        lastName: effectiveLastName,
        subtitle: effectiveSubtitle ?? undefined,
        avatar: memberProfile.user!.image
          ? yield* getFile({ key: memberProfile.user!.image })
          : undefined,
        orgId: memberProfile.organizationId,
        createdAt: Math.floor(new Date(memberProfile.createdAt).getTime() / 1000),
        name,
        email: memberProfile.user!.email,
      });

      yield* Effect.log(task, "Added member to MeiliSearch");
    }),
  ),
};
