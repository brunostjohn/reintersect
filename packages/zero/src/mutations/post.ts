import { TransactionService } from "@reintersect/effect/clientServices";
import { UlidSchema } from "@reintersect/effect/schema";
import { Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { hasName } from "#helpers/user";
import { adjustTeamCounters, assertPostOwnership } from "#mutations/post.utils";

export const postClientMutators = {
  subscribeComments: defineEffectMutator(
    Schema.Struct({
      postId: Schema.String,
      id: Schema.String,
      receiveNotifications: Schema.Boolean,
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
          if (subscriber.receiveNotifications === receiveNotifications) return Effect.succeed(true);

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
    Schema.Struct({
      title: Schema.Any,
      content: Schema.Any,
      teamSlug: Schema.String,
      id: Schema.String,
      createdAt: Schema.Int,
      eventId: UlidSchema,
    }),
    Effect.fn("post.create.client")(function* ({
      args: { title, content, teamSlug, id, createdAt, eventId },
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
                  q.where("deactivated", "=", false).whereExists("user", hasName),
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
        createdAt,
        updatedAt: createdAt,
        commentCount: 0,
        eventCount: 0,
      });

      yield* tx.mutate.teamMessageBoardEvent.insert({
        id: eventId,
        teamId: team.id,
        postId: id,
        sortPath: eventId,
      });

      yield* adjustTeamCounters({ teamId: team.id, postDelta: 1, eventDelta: 1 });
    }),
  ),
  delete: defineEffectMutator(
    Schema.Struct({
      postId: Schema.String,
      teamSlug: Schema.String,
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
                  q.where("deactivated", "=", false).whereExists("user", hasName),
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

      const feedEventMaybe = yield* tx
        .run(builder.teamMessageBoardEvent.where("postId", "=", postId).one())
        .pipe(Effect.map(Option.fromNullable));

      yield* Option.match(feedEventMaybe, {
        onNone: () => Effect.succeed(void 0),
        onSome: (feedEvent) => tx.mutate.teamMessageBoardEvent.delete({ id: feedEvent.id }),
      });

      yield* tx.mutate.teamMessageBoardPost.delete({
        id: postId,
      });

      yield* adjustTeamCounters({
        teamId: team.id,
        postDelta: -1,
        eventDelta: Option.isSome(feedEventMaybe) ? -1 : 0,
      });
    }),
  ),
  edit: defineEffectMutator(
    Schema.Struct({
      id: Schema.String,
      title: Schema.Any,
      content: Schema.Any,
    }),
    Effect.fn("post.edit.client")(function* ({ args: { id, title, content }, ctx: { memberId } }) {
      yield* assertPostOwnership(id, memberId);

      const tx = yield* TransactionService;

      yield* tx.mutate.teamMessageBoardPost.update({
        id,
        title,
        content,
        editedAt: Date.now(),
        updatedAt: Date.now(),
      });
    }),
  ),
};
