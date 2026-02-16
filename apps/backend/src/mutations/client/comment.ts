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
};
