import { defineEffectMutator } from "../effect/client";
import { type } from "arktype";
import { Effect, Option } from "effect";
import { TransactionService } from "../effect/txnService";
import { builder } from "@/zero";

export const postReactionClientMutators = {
  create: defineEffectMutator(
    type({
      emoji: "string",
      postId: "string",
      id: "string",
    }),
    Effect.fn("postReaction.create.client")(function* ({
      args: { emoji, postId, id },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;

      const post = yield* tx
        .run(
          builder.teamMessageBoardPost
            .where("id", "=", postId)
            .whereExists("team", (q) =>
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
            .one()
        )
        .pipe(Effect.andThen(Option.fromNullable));

      const reaction = yield* tx
        .run(
          builder.teamMessageBoardPostReaction
            .where("postId", "=", postId)
            .where("emoji", "=", emoji)
            .whereExists("createdByTeamMember", (q) => q.where("memberId", "=", memberId))
            .one()
        )
        .pipe(Effect.map(Option.fromNullable));

      if (reaction.pipe(Option.isSome))
        return yield* Effect.fail(new Error("Reaction already exists"));

      const teamMember = yield* tx
        .run(
          builder.teamMember
            .where("memberId", "=", memberId)
            .where("teamId", "=", post.teamId)
            .one()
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
    })
  ),
  delete: defineEffectMutator(
    type({
      emoji: "string",
      postId: "string",
    }),
    Effect.fn("postReaction.delete.client")(function* ({
      args: { emoji, postId },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;

      const reaction = yield* tx
        .run(
          builder.teamMessageBoardPostReaction
            .where("postId", "=", postId)
            .where("emoji", "=", emoji)
            .whereExists("createdByTeamMember", (q) => q.where("memberId", "=", memberId))
            .related("createdByTeamMember", (q) => q.related("member").one())
            .one()
        )
        .pipe(Effect.andThen(Option.fromNullable));

      if (reaction.createdByTeamMember?.memberId !== memberId)
        return yield* Effect.fail(new Error("You are not allowed to delete this reaction"));

      yield* tx.mutate.teamMessageBoardPostReaction.delete({
        id: reaction.id,
      });
    })
  ),
};
