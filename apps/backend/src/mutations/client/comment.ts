import { builder } from "@/zero";
import { createId } from "@paralleldrive/cuid2";
import { defineEffectMutator } from "@/zero/effect/client";
import { type } from "arktype";
import { Effect, Option } from "effect";
import { TransactionService } from "@/zero/effect/txnService";
import {
  postHavingTeamWithActiveTeamMemberWithActiveMemberIdAndUserId,
  activeTeamMemberHavingActiveMemberIdAndUserId,
} from "@/zero/utils";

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
      ctx: { memberId, userId, orgId },
    }) {
      const tx = yield* TransactionService;

      const team = yield* tx
        .run(
          builder.team
            .whereExists(
              "teamMembers",
              activeTeamMemberHavingActiveMemberIdAndUserId({ memberId, userId, orgId }),
            )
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

      const teamMember = yield* tx
        .run(
          activeTeamMemberHavingActiveMemberIdAndUserId({ memberId, userId, orgId })(
            builder.teamMember,
          )
            .where("teamId", "=", team.id)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      // User is replying to a comment
      if (repliesToId) {
        yield* Effect.annotateCurrentSpan({ isReply: true });

        const subscriber = yield* tx
          .run(
            builder.teamMessageBoardPostCommentThreadSubscriber
              .where("commentId", "=", repliesToId)
              .whereExists(
                "teamMember",
                activeTeamMemberHavingActiveMemberIdAndUserId({ memberId, userId, orgId }),
              )
              .one(),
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

      // User isn't replying to something
      if (!repliesToId) {
        yield* tx.mutate.teamMessageBoardPostCommentThreadSubscriber.insert({
          id: createId(),
          commentId: id,
          teamMemberId: teamMember.id,
          receiveNotifications: true,
        });
      }

      const subscriber = yield* tx
        .run(
          builder.teamMessageBoardPostSubscriber
            .where("postId", "=", postId)
            .whereExists(
              "teamMember",
              activeTeamMemberHavingActiveMemberIdAndUserId({ memberId, userId, orgId }),
            )
            .one(),
        )
        .pipe(Effect.map(Option.fromNullable));

      if (subscriber.pipe(Option.isSome)) return;

      yield* tx.mutate.teamMessageBoardPostSubscriber.insert({
        id: createId(),
        postId,
        teamMemberId: teamMember.id,
        receiveNotifications: true,
      });
    }),
  ),

  delete: defineEffectMutator(
    type({
      id: "string",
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
            .whereExists(
              "post",
              postHavingTeamWithActiveTeamMemberWithActiveMemberIdAndUserId({
                memberId,
                userId,
                orgId,
              }),
            )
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
    }),
  ),

  subscribeThread: defineEffectMutator(
    type({
      commentId: "string",
      id: "string",
      receiveNotifications: "boolean",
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
            .whereExists(
              "post",
              postHavingTeamWithActiveTeamMemberWithActiveMemberIdAndUserId({
                memberId,
                userId,
                orgId,
              }),
            )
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
          if (subscriber.receiveNotifications == receiveNotifications) return Effect.succeed(true);

          yield* tx.mutate.teamMessageBoardPostCommentThreadSubscriber.update({
            id: subscriber.id,
            receiveNotifications,
          });
        }),
        onNone: Effect.fn("comment.subscribeThread.onNone.client")(function* () {
          const teamMember = yield* tx
            .run(
              activeTeamMemberHavingActiveMemberIdAndUserId({ memberId, userId, orgId })(
                builder.teamMember,
              )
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
    type({
      commentId: "string",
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
          activeTeamMemberHavingActiveMemberIdAndUserId({ memberId, userId, orgId })(
            builder.teamMember,
          )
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
};
