import { TransactionService } from "@reintersect/effect/clientServices";
import { Effect, Option, Schema } from "effect";
import { builder } from "@/zero/builder";
import { defineEffectMutator } from "@/zero/effect/client";
import { AlreadyExistsException, NotAllowedException } from "@/zero/effect/errors";
import { inAccessibleTeamBySession, isActiveTeamMemberBySession } from "@/zero/helpers";

export const commentReactionClientMutators = {
  create: defineEffectMutator(
    Schema.Struct({
      emoji: Schema.String,
      commentId: Schema.String,
      id: Schema.String,
    }),
    Effect.fn("commentReaction.create.client")(function* ({
      args: { emoji, commentId, id },
      ctx: { memberId, orgId, userId },
    }) {
      const tx = yield* TransactionService;

      const comment = yield* tx
        .run(
          builder.teamMessageBoardPostComment
            .where("id", "=", commentId)
            .whereExists("post", inAccessibleTeamBySession({ memberId, userId, orgId }))
            .related("post")
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      const reaction = yield* tx
        .run(
          builder.teamMessageBoardPostCommentReaction
            .where("commentId", "=", commentId)
            .where("emoji", "=", emoji)
            .whereExists(
              "createdByTeamMember",
              isActiveTeamMemberBySession({ memberId, userId, orgId }),
            )
            .related("createdByTeamMember", (q) => q.related("member").one())
            .one(),
        )
        .pipe(Effect.map(Option.fromNullable));

      if (reaction.pipe(Option.isSome))
        return yield* Effect.fail(
          new AlreadyExistsException({
            message: "Reaction already exists",
            entityName: "commentReaction",
          }),
        );

      const teamMember = yield* tx
        .run(
          isActiveTeamMemberBySession({ memberId, userId, orgId })(builder.teamMember)
            .where("teamId", "=", comment.post!.teamId)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.teamMessageBoardPostCommentReaction.insert({
        id,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        createdByTeamMemberId: teamMember.id,
        commentId,
        emoji,
      });
    }),
  ),
  delete: defineEffectMutator(
    Schema.Struct({
      emoji: Schema.String,
      commentId: Schema.String,
    }),
    Effect.fn("commentReaction.delete.client")(function* ({
      args: { emoji, commentId },
      ctx: { memberId, orgId, userId },
    }) {
      const tx = yield* TransactionService;

      const comment = yield* tx
        .run(
          builder.teamMessageBoardPostComment
            .where("id", "=", commentId)
            .whereExists("post", inAccessibleTeamBySession({ memberId, userId, orgId }))
            .related("post")
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      const teamMember = yield* tx
        .run(
          isActiveTeamMemberBySession({ memberId, userId, orgId })(builder.teamMember)
            .where("teamId", "=", comment.post!.teamId)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      if (teamMember.memberId !== memberId)
        return yield* Effect.fail(
          new NotAllowedException({
            message: "You are not allowed to delete this reaction",
          }),
        );

      const reaction = yield* tx
        .run(
          builder.teamMessageBoardPostCommentReaction
            .where("commentId", "=", commentId)
            .where("emoji", "=", emoji)
            .whereExists(
              "createdByTeamMember",
              isActiveTeamMemberBySession({ memberId, userId, orgId }),
            )
            .related("createdByTeamMember", (q) => q.related("member").one())
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.teamMessageBoardPostCommentReaction.delete({
        id: reaction.id,
      });
    }),
  ),
};
