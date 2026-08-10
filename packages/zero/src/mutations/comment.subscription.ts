import { TransactionService } from "@reintersect/effect/clientServices";
import { Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { isActiveTeamMemberBySession } from "#helpers/index";
import { findLockedCommentPost } from "#mutations/lockedEntities";

export const commentSubscriptionClientMutators = {
  subscribeThread: defineEffectMutator(
    Schema.Struct({
      commentId: Schema.String,
      id: Schema.String,
      receiveNotifications: Schema.Boolean,
    }),
    Effect.fn("comment.subscribeThread.client")(function* ({
      args: { commentId, id, receiveNotifications },
      ctx,
    }) {
      const tx = yield* TransactionService;

      const { post } = yield* findLockedCommentPost({ commentId, ctx });
      const teamMember = yield* tx
        .run(
          isActiveTeamMemberBySession(ctx)(builder.teamMember)
            .where("teamId", "=", post.teamId)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      const subscriberMaybe = yield* tx
        .run(
          builder.teamMessageBoardPostCommentThreadSubscriber
            .where("commentId", "=", commentId)
            .where("teamMemberId", "=", teamMember.id)
            .one(),
        )
        .pipe(Effect.map(Option.fromNullable));

      yield* Option.match(subscriberMaybe, {
        onSome: Effect.fn("comment.subscribeThread.onSome.client")(function* (subscriber) {
          if (subscriber.receiveNotifications === receiveNotifications) return;

          yield* tx.mutate.teamMessageBoardPostCommentThreadSubscriber.update({
            id: subscriber.id,
            receiveNotifications,
          });
        }),
        onNone: Effect.fn("comment.subscribeThread.onNone.client")(function* () {
          yield* tx.mutate.teamMessageBoardPostCommentThreadSubscriber.insert({
            id,
            commentId,
            teamMemberId: teamMember.id,
            receiveNotifications,
          });
        }),
      });
    }),
  ),
};
