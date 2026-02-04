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

      yield* memberClientMutators.updateProfile.effect({
        args: { firstName, lastName, subtitle },
        ctx: { memberId, userId, orgId, ...restCtx },
      });

      const task = yield* meilisearch.members.addDocument({
        id: memberProfile.id,
        userId: memberProfile.user!.id,
        firstName: memberProfile.user!.firstName!,
        lastName: memberProfile.user!.lastName!,
        subtitle: memberProfile.subtitle ?? undefined,
        avatar: yield* getFile({ key: memberProfile.user!.image }),
        orgId: memberProfile.organizationId,
        createdAt: Math.floor(new Date(memberProfile.createdAt).getTime() / 1000),
        name: `${memberProfile.user!.firstName} ${memberProfile.user!.lastName}`,
        email: memberProfile.user!.email,
      });

      yield* Effect.log(task, "Added member to MeiliSearch");
    }),
  ),
};
