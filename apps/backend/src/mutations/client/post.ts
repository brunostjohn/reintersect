import { builder } from "@/zero";
import { Effect, Option } from "effect";
import { TransactionService } from "@/zero/effect/txnService";
import { defineEffectMutator } from "@/zero/effect/client";
import { type } from "arktype";

export const postClientMutators = {
  subscribeComments: defineEffectMutator(
    type({
      postId: "string",
      id: "string",
      receiveNotifications: "boolean",
    }),
    Effect.fn("post.subscribeComments.client")(function* ({
      args: { postId, id, receiveNotifications },
      ctx: { userId },
    }) {
      const tx = yield* TransactionService;

      const subscriberMaybe = yield* tx
        .run(
          builder.teamMessageBoardPostSubscriber
            .where("postId", "=", postId)
            .whereExists("teamMember", (q) =>
              q.whereExists("member", (q) =>
                q.where("userId", "=", userId).where("deactivated", "=", false),
              ),
            )
            .one(),
        )
        .pipe(Effect.map(Option.fromNullable));

      yield* Option.match(subscriberMaybe, {
        onSome: Effect.fn("post.subscribeComments.onSome.client")(function* (subscriber) {
          if (subscriber.receiveNotifications == receiveNotifications) return Effect.succeed(true);

          yield* tx.mutate.teamMessageBoardPostSubscriber.update({
            id: subscriber.id,
            receiveNotifications,
          });
        }),
        onNone: Effect.fn("post.subscribeComments.onNone.client")(function* () {
          const teamMember = yield* tx
            .run(
              builder.teamMember
                .whereExists("member", (q) =>
                  q.where("userId", "=", userId).where("deactivated", "=", false),
                )
                .one(),
            )
            .pipe(Effect.andThen(Option.fromNullable));

          yield* tx.mutate.teamMessageBoardPostSubscriber.insert({
            id,
            postId,
            teamMemberId: teamMember.id,
            receiveNotifications,
          });
        }),
      });
    }),
  ),
  create: defineEffectMutator(
    type({
      title: "unknown.any",
      content: "unknown.any",
      teamSlug: "string",
      id: "string",
    }),
    Effect.fn("post.create.client")(function* ({
      args: { title, content, teamSlug, id },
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
                      q.where("firstName", "!=", "null").where("lastName", "!=", "null"),
                    ),
                ),
            )
            .where("slug", "=", teamSlug)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.teamMessageBoardPost.insert({
        id,
        title,
        content,
        teamId: team.id,
        authorId: memberId,
        createdAt: new Date().getTime(),
        updatedAt: new Date().getTime(),
      });
    }),
  ),
  delete: defineEffectMutator(
    type({
      postId: "string",
      teamSlug: "string",
    }),
    Effect.fn("post.delete.client")(function* ({ args: { postId, teamSlug }, ctx: { memberId } }) {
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
                      q.where("firstName", "!=", "null").where("lastName", "!=", "null"),
                    ),
                ),
            )
            .where("slug", "=", teamSlug)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx
        .run(
          builder.teamMessageBoardPost
            .where("id", "=", postId)
            .where("teamId", "=", team.id)
            .where("authorId", "=", memberId)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.teamMessageBoardPost.delete({
        id: postId,
      });
    }),
  ),
};
