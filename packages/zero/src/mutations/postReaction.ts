import { TransactionService } from "@reintersect/effect/clientServices";
import { Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { AlreadyExistsException, NotAllowedException } from "#effect/errors";
import { hasActiveTeamMemberBySession, isActiveTeamMemberBySession } from "#helpers/index";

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
      ctx: { memberId, orgId, userId },
    }) {
      const tx = yield* TransactionService;

      const post = yield* tx
        .run(
          builder.teamMessageBoardPost
            .where("id", "=", postId)
            .whereExists("team", hasActiveTeamMemberBySession({ memberId, userId, orgId }))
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
              isActiveTeamMemberBySession({ memberId, userId, orgId }),
            )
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
          isActiveTeamMemberBySession({ memberId, userId, orgId })(builder.teamMember)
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
              isActiveTeamMemberBySession({ memberId, userId, orgId }),
            )
            .related("createdByTeamMember", (q) => q.related("member").one())
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      if (reaction.createdByTeamMember?.memberId !== memberId)
        return yield* new NotAllowedException({
          message: "You are not allowed to delete this reaction",
        });

      yield* tx.mutate.teamMessageBoardPostReaction.delete({
        id: reaction.id,
      });
    }),
  ),
};
