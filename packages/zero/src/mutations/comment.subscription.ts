import { createId } from "@paralleldrive/cuid2";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { inAccessibleTeamBySession, isActiveTeamMemberBySession } from "#helpers/index";

export const commentSubscriptionClientMutators = {
  subscribeThread: defineEffectMutator(
    Schema.Struct({
      commentId: Schema.String,
      id: Schema.String,
      receiveNotifications: Schema.Boolean,
    }),
    Effect.fn("comment.subscribeThread.client")(function* ({
      args: { commentId, id, receiveNotifications },
      ctx: { memberId, userId, orgId },
    }) {
      const tx = yield* TransactionService;

      const commentWithPostMaybe = yield* tx
        .run(
          builder.teamMessageBoardPostComment
            .where("id", "=", commentId)
            .whereExists("post", inAccessibleTeamBySession({ memberId, userId, orgId }))
            .related("post")
            .one(),
        )
        .pipe(Effect.map(Option.fromNullable));

      const commentWithPost = yield* Option.match(commentWithPostMaybe, {
        onSome: (comment) => Effect.succeed(comment),
        onNone: () => Effect.fail(new Error("Comment not found or access denied")),
      });

      const postTeamId = commentWithPost.post!.teamId;

      const subscriberMaybe = yield* tx
        .run(
          builder.teamMessageBoardPostCommentThreadSubscriber
            .where("commentId", "=", commentId)
            .whereExists("teamMember", (q) =>
              q.whereExists("member", (q) =>
                q.where("userId", "=", userId).where("deactivated", "=", false),
              ),
            )
            .one(),
        )
        .pipe(Effect.map(Option.fromNullable));

      yield* Option.match(subscriberMaybe, {
        onSome: Effect.fn("comment.subscribeThread.onSome.client")(function* (subscriber) {
          if (subscriber.receiveNotifications === receiveNotifications) return Effect.succeed(true);

          yield* tx.mutate.teamMessageBoardPostCommentThreadSubscriber.update({
            id: subscriber.id,
            receiveNotifications,
          });
        }),
        onNone: Effect.fn("comment.subscribeThread.onNone.client")(function* () {
          const teamMember = yield* tx
            .run(
              isActiveTeamMemberBySession({ memberId, userId, orgId })(builder.teamMember)
                .where("teamId", "=", postTeamId)
                .one(),
            )
            .pipe(Effect.andThen(Option.fromNullable));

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
  markAsRead: defineEffectMutator(
    Schema.Struct({
      commentId: Schema.String,
    }),
    Effect.fn("comment.markAsRead.client")(function* ({
      args: { commentId },
      ctx: { memberId, userId, orgId },
    }) {
      const tx = yield* TransactionService;

      const comment = yield* tx
        .run(builder.teamMessageBoardPostComment.where("id", "=", commentId).one())
        .pipe(Effect.andThen(Option.fromNullable));

      yield* Effect.annotateCurrentSpan({ commentId, commentFound: true });

      const post = yield* tx
        .run(builder.teamMessageBoardPost.where("id", "=", comment.postId).one())
        .pipe(Effect.andThen(Option.fromNullable));
      yield* Effect.annotateCurrentSpan({ postFound: true, postId: comment.postId });

      const teamMember = yield* tx
        .run(
          isActiveTeamMemberBySession({ memberId, userId, orgId })(builder.teamMember)
            .where("teamId", "=", post.teamId)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));
      yield* Effect.annotateCurrentSpan({ teamMemberFound: true, teamMemberId: teamMember.id });

      if (comment.repliesToId) {
        const maybeThreadSubscriber = yield* tx
          .run(
            builder.teamMessageBoardPostCommentThreadSubscriber
              .where("commentId", "=", comment.repliesToId)
              .whereExists("teamMember", (q) => q.where("memberId", "=", memberId))
              .one(),
          )
          .pipe(Effect.map(Option.fromNullable));

        yield* Option.match(maybeThreadSubscriber, {
          onSome: Effect.fn("comment.markAsRead.thread.onSome.client")(function* (subscriber) {
            yield* Effect.annotateCurrentSpan({ commentId, subscriberId: subscriber.id });

            if ((subscriber.lastSeenSubreplyTime ?? 0) >= comment.createdAt) return;

            yield* tx.mutate.teamMessageBoardPostCommentThreadSubscriber.update({
              id: subscriber.id,
              lastSeenSubreplyId: comment.id,
              lastSeenSubreplyTime: comment.createdAt,
            });
          }),
          onNone: Effect.fn("comment.markAsRead.thread.onNone.client")(function* () {
            yield* Effect.annotateCurrentSpan({ commentId, subscriberId: null });
            yield* tx.mutate.teamMessageBoardPostCommentThreadSubscriber.insert({
              id: createId(),
              commentId: comment.repliesToId!,
              teamMemberId: teamMember.id,
              receiveNotifications: false,
              lastSeenSubreplyId: comment.id,
              lastSeenSubreplyTime: comment.createdAt,
            });
          }),
        });
      }

      if (!comment.repliesToId) {
        const maybePostSubscriber = yield* tx
          .run(
            builder.teamMessageBoardPostSubscriber
              .where("postId", "=", comment.postId)
              .whereExists("teamMember", (q) => q.where("memberId", "=", memberId))
              .one(),
          )
          .pipe(Effect.map(Option.fromNullable));

        yield* Option.match(maybePostSubscriber, {
          onSome: Effect.fn("comment.markAsRead.post.onSome.client")(function* (subscriber) {
            yield* Effect.annotateCurrentSpan({ commentId, subscriberId: subscriber.id });
            if ((subscriber.lastSeenReplyTime ?? 0) >= comment.createdAt) return;
            yield* tx.mutate.teamMessageBoardPostSubscriber.update({
              id: subscriber.id,
              lastSeenReplyId: comment.id,
              lastSeenReplyTime: comment.createdAt,
            });
          }),
          onNone: Effect.fn("comment.markAsRead.post.onNone.client")(function* () {
            yield* Effect.annotateCurrentSpan({ commentId, subscriberId: null });
            yield* tx.mutate.teamMessageBoardPostSubscriber.insert({
              id: createId(),
              postId: comment.postId,
              teamMemberId: teamMember.id,
              receiveNotifications: false,
              lastSeenReplyId: comment.id,
              lastSeenReplyTime: comment.createdAt,
            });
          }),
        });
      }
    }),
  ),
};
