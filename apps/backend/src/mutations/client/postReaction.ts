import { defineEffectMutator } from "@/zero/effect/client";
import { type } from "arktype";
import { Effect, Option } from "effect";
import { TransactionService } from "@/zero/effect/txnService";
import { builder } from "@/zero";
import {
  activeTeamMemberHavingActiveMemberIdAndUserId,
  teamHavingActiveTeamMemberWithActiveMemberIdAndUserId,
} from "@/zero/utils";
import { AlreadyExistsException, NotAllowedException } from "@/zero/effect/errors";

export const postReactionClientMutators = {
  create: defineEffectMutator(
    type({
      emoji: "string",
      postId: "string",
      id: "string",
    }),
    Effect.fn("postReaction.create.client")(function* ({
      args: { emoji, postId, id },
      ctx: { memberId, orgId, userId },
    }) {
      const tx = yield* TransactionService;

      const post = yield* tx
        .run(
          builder.teamMessageBoardPost
            .where("id", "=", postId)
            .whereExists(
              "team",
              teamHavingActiveTeamMemberWithActiveMemberIdAndUserId({ memberId, userId, orgId }),
            )
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      const reaction = yield* tx
        .run(
          builder.teamMessageBoardPostReaction
            .where("postId", "=", postId)
            .where("emoji", "=", emoji)
            .whereExists(
              "createdByTeamMember",
              activeTeamMemberHavingActiveMemberIdAndUserId({ memberId, userId, orgId }),
            )
            .one(),
        )
        .pipe(Effect.map(Option.fromNullable));

      if (reaction.pipe(Option.isSome))
        return yield* Effect.fail(
          new AlreadyExistsException({
            message: "Reaction already exists",
            entityName: "postReaction",
          }),
        );

      const teamMember = yield* tx
        .run(
          activeTeamMemberHavingActiveMemberIdAndUserId({ memberId, userId, orgId })(
            builder.teamMember,
          )
            .where("teamId", "=", post.teamId)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.teamMessageBoardPostReaction.insert({
        id,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        createdByTeamMemberId: teamMember.id,
        postId,
        emoji,
      });
    }),
  ),
  delete: defineEffectMutator(
    type({
      emoji: "string",
      postId: "string",
    }),
    Effect.fn("postReaction.delete.client")(function* ({
      args: { emoji, postId },
      ctx: { memberId, orgId, userId },
    }) {
      const tx = yield* TransactionService;

      const reaction = yield* tx
        .run(
          builder.teamMessageBoardPostReaction
            .where("postId", "=", postId)
            .where("emoji", "=", emoji)
            .whereExists(
              "createdByTeamMember",
              activeTeamMemberHavingActiveMemberIdAndUserId({ memberId, userId, orgId }),
            )
            .related("createdByTeamMember", (q) => q.related("member").one())
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      if (reaction.createdByTeamMember?.memberId !== memberId)
        return yield* Effect.fail(
          new NotAllowedException({ message: "You are not allowed to delete this reaction" }),
        );

      yield* tx.mutate.teamMessageBoardPostReaction.delete({
        id: reaction.id,
      });
    }),
  ),
};
