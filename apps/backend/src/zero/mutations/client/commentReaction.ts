import { defineEffectMutator } from "../effect/client";
import { type } from "arktype";
import { Effect, Option } from "effect";
import { TransactionService } from "../effect/txnService";
import { builder } from "@/zero";

export const commentReactionClientMutators = {
  create: defineEffectMutator(
    type({
      emoji: "string",
      commentId: "string",
      id: "string",
    }),
    Effect.fn("commentReaction.create.client")(function* ({
      args: { emoji, commentId, id },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;

      const comment = yield* tx
        .run(
          builder.teamMessageBoardPostComment
            .where("id", "=", commentId)
            .whereExists("post", (q) =>
              q.whereExists("team", (q) =>
                q.whereExists("teamMembers", (q) =>
                  q
                    .where("memberId", "=", memberId)
                    .where("disabled", "=", false)
                    .whereExists("member", (q) =>
                      q
                        .where("deactivated", "=", false)
                        .whereExists("user", (q) =>
                          q.where("firstName", "!=", "null").where("lastName", "!=", "null")
                        )
                    )
                )
              )
            )
            .related("post")
            .one()
        )
        .pipe(Effect.andThen(Option.fromNullable));

      const reaction = yield* tx
        .run(
          builder.teamMessageBoardPostCommentReaction
            .where("commentId", "=", commentId)
            .where("emoji", "=", emoji)
            .whereExists("createdByTeamMember", (q) => q.where("memberId", "=", memberId))
            .related("createdByTeamMember", (q) => q.related("member").one())
            .one()
        )
        .pipe(Effect.map(Option.fromNullable));

      if (reaction.pipe(Option.isSome))
        return yield* Effect.fail(new Error("Reaction already exists"));

      const teamMember = yield* tx
        .run(
          builder.teamMember
            .where("memberId", "=", memberId)
            .where("teamId", "=", comment.post!.teamId)
            .one()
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
    })
  ),
  delete: defineEffectMutator(
    type({
      emoji: "string",
      commentId: "string",
    }),
    Effect.fn("commentReaction.delete.client")(function* ({
      args: { emoji, commentId },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;

      const comment = yield* tx
        .run(
          builder.teamMessageBoardPostComment
            .where("id", "=", commentId)
            .whereExists("post", (q) =>
              q.whereExists("team", (q) =>
                q.whereExists("teamMembers", (q) =>
                  q
                    .where("memberId", "=", memberId)
                    .where("disabled", "=", false)
                    .whereExists("member", (q) =>
                      q
                        .where("deactivated", "=", false)
                        .whereExists("user", (q) =>
                          q.where("firstName", "!=", "null").where("lastName", "!=", "null")
                        )
                    )
                )
              )
            )
            .related("post")
            .one()
        )
        .pipe(Effect.andThen(Option.fromNullable));

      const teamMember = yield* tx
        .run(
          builder.teamMember
            .where("memberId", "=", memberId)
            .where("teamId", "=", comment.post!.teamId)
            .one()
        )
        .pipe(Effect.andThen(Option.fromNullable));

      if (teamMember.memberId !== memberId)
        return yield* Effect.fail(new Error("You are not allowed to delete this reaction"));

      const reaction = yield* tx
        .run(
          builder.teamMessageBoardPostCommentReaction
            .where("commentId", "=", commentId)
            .where("emoji", "=", emoji)
            .whereExists("createdByTeamMember", (q) => q.where("memberId", "=", memberId))
            .related("createdByTeamMember", (q) => q.related("member").one())
            .one()
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.teamMessageBoardPostCommentReaction.delete({
        id: reaction.id,
      });
    })
  ),
};
