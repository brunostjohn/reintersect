import { builder } from "@/zero";
import { createId } from "@paralleldrive/cuid2";
import { defineEffectMutator } from "../effect/client";
import { type } from "arktype";
import { Effect, Option } from "effect";
import { TransactionService } from "../effect/txnService";

export const commentClientMutators = {
  create: defineEffectMutator(
    type({
      content: "unknown.any",
      postId: "string",
      id: "string",
      repliesToId: "string?",
    }),
    Effect.fn("comment.create.client")(function* ({
      args: { postId, content, id, repliesToId },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;

      const team = yield* tx
        .run(
          builder.team
            .whereExists("teamMembers", (q) =>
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
            .one()
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.teamMessageBoardPostComment.insert({
        id,
        content,
        postId,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        authorId: memberId,
        repliesToId,
      });

      const teamMember = yield* tx
        .run(
          builder.teamMember.where("memberId", "=", memberId).where("teamId", "=", team.id).one()
        )
        .pipe(Effect.andThen(Option.fromNullable));

      if (repliesToId) {
        const subscriber = yield* tx
          .run(
            builder.teamMessageBoardPostCommentThreadSubscriber
              .where("commentId", "=", repliesToId)
              .whereExists("teamMember", (q) => q.where("memberId", "=", memberId))
              .one()
          )
          .pipe(Effect.map(Option.fromNullable));

        if (subscriber.pipe(Option.isNone)) {
          yield* tx.mutate.teamMessageBoardPostCommentThreadSubscriber.insert({
            id: createId(),
            commentId: repliesToId,
            teamMemberId: teamMember.id,
            receiveNotifications: true,
          });
        }
      }

      const subscriber = yield* tx
        .run(
          builder.teamMessageBoardPostSubscriber
            .where("postId", "=", postId)
            .whereExists("teamMember", (q) => q.where("memberId", "=", memberId))
            .one()
        )
        .pipe(Effect.map(Option.fromNullable));

      if (subscriber.pipe(Option.isSome)) return;

      yield* tx.mutate.teamMessageBoardPostSubscriber.insert({
        id: createId(),
        postId,
        teamMemberId: teamMember.id,
        receiveNotifications: true,
      });
    })
  ),

  delete: defineEffectMutator(
    type({
      id: "string",
    }),
    Effect.fn("comment.delete.client")(function* ({ args: { id }, ctx: { memberId } }) {
      const tx = yield* TransactionService;

      yield* tx
        .run(
          builder.teamMessageBoardPostComment
            .where("id", "=", id)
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
            .one()
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.teamMessageBoardPostComment.delete({
        id,
      });
    })
  ),
};
