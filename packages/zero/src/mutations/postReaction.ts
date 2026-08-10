import { TransactionService } from "@reintersect/effect/clientServices";
import { Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { AlreadyExistsException, NotAllowedException } from "#effect/errors";
import { isActiveTeamMemberBySession } from "#helpers/index";
import { findLockedAccessiblePost } from "#mutations/lockedEntities";

export const postReactionClientMutators = {
  create: defineEffectMutator(
    Schema.Struct({
      emoji: Schema.String,
      postId: Schema.String,
      id: Schema.String,
      createdAt: Schema.Int,
    }),
    Effect.fn("postReaction.create.client")(function* ({
      args: { emoji, postId, id, createdAt },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const post = yield* findLockedAccessiblePost({ postId, ctx });

      const reaction = yield* tx
        .run(
          builder.teamMessageBoardPostReaction
            .where("postId", "=", postId)
            .where("emoji", "=", emoji)
            .whereExists("createdByTeamMember", isActiveTeamMemberBySession(ctx))
            .one(),
        )
        .pipe(Effect.map(Option.fromNullable));

      if (reaction.pipe(Option.isSome))
        return yield* new AlreadyExistsException({
          message: "Reaction already exists",
          entityName: "postReaction",
        });

      const teamMember = yield* tx
        .run(
          isActiveTeamMemberBySession(ctx)(builder.teamMember)
            .where("teamId", "=", post.teamId)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.teamMessageBoardPostReaction.insert({
        id,
        createdAt,
        updatedAt: createdAt,
        createdByTeamMemberId: teamMember.id,
        postId,
        emoji,
      });
    }),
  ),
  delete: defineEffectMutator(
    Schema.Struct({
      emoji: Schema.String,
      postId: Schema.String,
    }),
    Effect.fn("postReaction.delete.client")(function* ({ args: { emoji, postId }, ctx }) {
      const tx = yield* TransactionService;

      yield* findLockedAccessiblePost({ postId, ctx });

      const reaction = yield* tx
        .run(
          builder.teamMessageBoardPostReaction
            .where("postId", "=", postId)
            .where("emoji", "=", emoji)
            .whereExists("createdByTeamMember", isActiveTeamMemberBySession(ctx))
            .related("createdByTeamMember", (q) => q.related("member").one())
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      if (reaction.createdByTeamMember?.memberId !== ctx.memberId)
        return yield* new NotAllowedException({
          message: "You are not allowed to delete this reaction",
        });

      yield* tx.mutate.teamMessageBoardPostReaction.delete({
        id: reaction.id,
      });
    }),
  ),
};
