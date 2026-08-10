import { TransactionService } from "@reintersect/effect/clientServices";
import { Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { AlreadyExistsException, NotAllowedException } from "#effect/errors";
import { isActiveTeamMemberBySession } from "#helpers/index";
import { findLockedCommentPost } from "#mutations/lockedEntities";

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
      ctx,
    }) {
      const tx = yield* TransactionService;
      const { post } = yield* findLockedCommentPost({ commentId, ctx });

      const reaction = yield* tx
        .run(
          builder.teamMessageBoardPostCommentReaction
            .where("commentId", "=", commentId)
            .where("emoji", "=", emoji)
            .whereExists("createdByTeamMember", isActiveTeamMemberBySession(ctx))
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
          isActiveTeamMemberBySession(ctx)(builder.teamMember)
            .where("teamId", "=", post.teamId)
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
    Effect.fn("commentReaction.delete.client")(function* ({ args: { emoji, commentId }, ctx }) {
      const tx = yield* TransactionService;
      const { post } = yield* findLockedCommentPost({ commentId, ctx });

      const teamMember = yield* tx
        .run(
          isActiveTeamMemberBySession(ctx)(builder.teamMember)
            .where("teamId", "=", post.teamId)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      if (teamMember.memberId !== ctx.memberId)
        return yield* new NotAllowedException({
          message: "You are not allowed to delete this reaction",
        });

      const reaction = yield* tx
        .run(
          builder.teamMessageBoardPostCommentReaction
            .where("commentId", "=", commentId)
            .where("emoji", "=", emoji)
            .whereExists("createdByTeamMember", isActiveTeamMemberBySession(ctx))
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
