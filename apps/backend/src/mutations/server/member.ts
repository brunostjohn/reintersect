import { builder } from "@/zero";
import { memberClientMutators } from "@/mutations/client";
import { assert } from "@/effectUtils";
import { defineServerEffectMutator } from "@/zero/effect/server";
import { Effect, Option } from "effect";
import { type } from "arktype";
import { TransactionService } from "@/zero/effect/txnService";
import { activeMemberHavingActiveUserId } from "@/zero/utils";
import { S3Service, MeilisearchService } from "@/services";

export const memberServerMutators = {
  updateProfile: defineServerEffectMutator(
    type({
      firstName: "string?",
      lastName: "string?",
      subtitle: "string?",
    }),
    Effect.fn("member.updateProfile.server")(function* ({
      args: { firstName, lastName, subtitle },
      ctx: { memberId, userId, orgId, ...restCtx },
    }) {
      const tx = yield* TransactionService;
      const meilisearch = yield* MeilisearchService;
      const { getFile } = yield* S3Service;

      const memberProfile = yield* tx
        .run(
          activeMemberHavingActiveUserId({ userId, orgId })(builder.member)
            .where("id", "=", memberId)
            .related("user", (q) => q.one())
            .one(),
        )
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
        ctx: { memberId, userId, orgId, ...restCtx },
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
        avatar: yield* getFile({ key: memberProfile.user!.image }),
        orgId: memberProfile.organizationId,
        createdAt: Math.floor(new Date(memberProfile.createdAt).getTime() / 1000),
        name,
        email: memberProfile.user!.email,
      });

      yield* Effect.log(task, "Added member to MeiliSearch");
    }),
  ),
};
