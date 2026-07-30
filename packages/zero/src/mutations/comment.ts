import { createId } from "@paralleldrive/cuid2";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema } from "@reintersect/effect/schema";
import { Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { inAccessibleTeamBySession, isActiveTeamMemberBySession } from "#helpers/index";
import { assertCommentOwnership } from "#mutations/comment.utils";

export const commentClientMutators = {
  create: defineEffectMutator(
    Schema.Struct({
      content: Schema.Any,
      postId: Schema.String,
      id: Schema.String,
      repliesToId: Schema.optional(Schema.String),
    }),
    Effect.fn("comment.create.client")(function* ({
      args: { postId, content, id, repliesToId },
      ctx: { memberId, userId, orgId },
    }) {
      const tx = yield* TransactionService;

      const team = yield* tx
        .run(
          builder.team
            .whereExists("teamMembers", isActiveTeamMemberBySession({ memberId, userId, orgId }))
            .one(),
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

      const commentCountOld = yield* tx
        .run(builder.teamMessageBoardPost.where("id", "=", postId).one())
        .pipe(
          Effect.map(Option.fromNullable),
          Effect.andThen(Option.map((post) => post.commentCount)),
        );

      yield* tx.mutate.teamMessageBoardPost.update({
        id: postId,
        commentCount: commentCountOld + 1,
      });

      const teamMember = yield* tx
        .run(
          isActiveTeamMemberBySession({ memberId, userId, orgId })(builder.teamMember)
            .where("teamId", "=", team.id)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      // User is replying to a comment
      if (repliesToId) {
        yield* Effect.annotateCurrentSpan({ isReply: true });
      }

      const threadCommentId = repliesToId ?? id;
      const threadSubscribers = yield* tx.run(
        builder.teamMessageBoardPostCommentThreadSubscriber
          .where("commentId", "=", threadCommentId)
          .whereExists("teamMember", isActiveTeamMemberBySession({ memberId, userId, orgId })),
      );

      if (threadSubscribers.length === 0) {
        yield* tx.mutate.teamMessageBoardPostCommentThreadSubscriber.insert({
          id: createId(),
          commentId: threadCommentId,
          teamMemberId: teamMember.id,
          receiveNotifications: true,
        });
      }

      const mutedThreadSubscribers = threadSubscribers
        .filter(({ receiveNotifications }) => !receiveNotifications)
        .map(({ id: subscriberId }) => ({ id: subscriberId, receiveNotifications: true }));

      if (mutedThreadSubscribers.length > 0) {
        yield* tx.mutate.teamMessageBoardPostCommentThreadSubscriber.updateMany(
          mutedThreadSubscribers,
        );
      }

      const postSubscribers = yield* tx.run(
        builder.teamMessageBoardPostSubscriber
          .where("postId", "=", postId)
          .whereExists("teamMember", isActiveTeamMemberBySession({ memberId, userId, orgId })),
      );

      if (postSubscribers.length === 0) {
        yield* tx.mutate.teamMessageBoardPostSubscriber.insert({
          id: createId(),
          postId,
          teamMemberId: teamMember.id,
          receiveNotifications: true,
        });
      }

      const mutedPostSubscribers = postSubscribers
        .filter(({ receiveNotifications }) => !receiveNotifications)
        .map(({ id: subscriberId }) => ({ id: subscriberId, receiveNotifications: true }));

      if (mutedPostSubscribers.length > 0) {
        yield* tx.mutate.teamMessageBoardPostSubscriber.updateMany(mutedPostSubscribers);
      }
    }),
  ),

  delete: defineEffectMutator(
    Schema.Struct({
      id: Schema.String,
    }),
    Effect.fn("comment.delete.client")(function* ({
      args: { id },
      ctx: { memberId, userId, orgId },
    }) {
      const tx = yield* TransactionService;

      yield* Effect.annotateCurrentSpan({ commentId: id, memberId, userId, orgId });

      const comment = yield* tx
        .run(
          builder.teamMessageBoardPostComment
            .where("id", "=", id)
            .whereExists("post", inAccessibleTeamBySession({ memberId, userId, orgId }))
            .one(),
        )
        .pipe(
          Effect.andThen(Option.fromNullable),
          Effect.onError(() => Effect.annotateCurrentSpan({ commentFound: false })),
        );

      yield* Effect.annotateCurrentSpan({ commentFound: true, commentId: id, ...comment });

      yield* tx.mutate.teamMessageBoardPostComment.delete({
        id,
      });

      const commentCountOld = yield* tx
        .run(builder.teamMessageBoardPost.where("id", "=", comment.postId).one())
        .pipe(
          Effect.map(Option.fromNullable),
          Effect.andThen(Option.map((post) => post.commentCount)),
        );

      yield* tx.mutate.teamMessageBoardPost.update({
        id: comment.postId,
        commentCount: commentCountOld - 1,
      });
    }),
  ),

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

      // Verify the comment exists and user has access, and get the post's teamId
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

      // Comment is a reply - use thread subscriber table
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

      // Comment is a top-level comment - use post subscriber table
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

  edit: defineEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
      content: Schema.Any,
    }),
    Effect.fn("comment.edit.client")(function* ({ args: { id, content }, ctx: { memberId } }) {
      yield* assertCommentOwnership(id, memberId);

      const tx = yield* TransactionService;

      yield* tx.mutate.teamMessageBoardPostComment.update({
        id,
        content,
        editedAt: Date.now(),
        updatedAt: Date.now(),
      });
    }),
  ),
};
