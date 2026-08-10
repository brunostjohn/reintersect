import { createId } from "@paralleldrive/cuid2";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema } from "@reintersect/effect/schema";
import { Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { inAccessibleTeamBySession, isActiveTeamMemberBySession } from "#helpers/index";
import { assertCommentOwnership } from "#mutations/comment.utils";

export const commentCoreClientMutators = {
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
