import { TransactionService } from "@reintersect/effect/clientServices";
import { Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { AlreadyExistsException, NotAllowedException } from "#effect/errors";
import { inAccessibleTeamBySession, isActiveTeamMemberBySession } from "#helpers/index";

export const commentReactionClientMutators = {
  create: defineEffectMutator(
    Schema.Struct({
      emoji: Schema.String,
      commentId: Schema.String,
      id: Schema.String,
      createdAt: Schema.Int,
    }),
    Effect.fn("commentReaction.create.client")(function* ({
      args: { emoji, commentId, id, createdAt },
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
        return yield* new AlreadyExistsException({
          message: "Reaction already exists",
          entityName: "commentReaction",
        });

      const teamMember = yield* tx
        .run(
          isActiveTeamMemberBySession({ memberId, userId, orgId })(builder.teamMember)
            .where("teamId", "=", comment.post!.teamId)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.teamMessageBoardPostCommentReaction.insert({
        id,
        createdAt,
        updatedAt: createdAt,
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
        return yield* new NotAllowedException({
          message: "You are not allowed to delete this reaction",
        });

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
