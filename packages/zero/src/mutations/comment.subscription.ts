import { TransactionService } from "@reintersect/effect/clientServices";
import { Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { isActiveTeamMemberBySession, type SessionCtx } from "#helpers/index";
import { ensurePostFollow } from "#mutations/comment.utils";
import { findLockedCommentPost } from "#mutations/lockedEntities";
import { canonicalThreadNotificationFields } from "#mutations/notificationPreferences";

interface SetThreadNotificationMuteOptions {
  commentId: string;
  ctx: SessionCtx;
  id: string;
  notificationsMuted: boolean;
}

const setThreadNotificationMute = Effect.fn("comment.setNotificationMute.client")(function* ({
  commentId,
  ctx,
  id,
  notificationsMuted,
}: SetThreadNotificationMuteOptions) {
  const tx = yield* TransactionService;

  const { post } = yield* findLockedCommentPost({ commentId, ctx });
  const teamMember = yield* tx
    .run(
      isActiveTeamMemberBySession(ctx)(builder.teamMember).where("teamId", "=", post.teamId).one(),
    )
    .pipe(Effect.andThen(Option.fromNullable));

  const subscriber = yield* tx
    .run(
      builder.teamMessageBoardPostCommentThreadSubscriber
        .where("commentId", "=", commentId)
        .where("teamMemberId", "=", teamMember.id)
        .one(),
    )
    .pipe(Effect.map(Option.fromNullable));
  const notificationFields = canonicalThreadNotificationFields(notificationsMuted);

  yield* Option.match(subscriber, {
    onSome: (existing) => {
      if (
        existing.notificationsMuted === notificationFields.notificationsMuted &&
        existing.receiveNotifications === notificationFields.receiveNotifications
      ) {
        return Effect.void;
      }

      return tx.mutate.teamMessageBoardPostCommentThreadSubscriber.update({
        id: existing.id,
        ...notificationFields,
      });
    },
    onNone: () =>
      tx.mutate.teamMessageBoardPostCommentThreadSubscriber.insert({
        id,
        commentId,
        teamMemberId: teamMember.id,
        ...notificationFields,
      }),
  });

  return { postId: post.id, teamMemberId: teamMember.id };
});

export const commentSubscriptionClientMutators = {
  setNotificationMute: defineEffectMutator(
    Schema.Struct({
      commentId: Schema.String,
      id: Schema.String,
      notificationsMuted: Schema.Boolean,
    }),
    Effect.fn("comment.setNotificationMute.clientMutator")(function* ({ args, ctx }) {
      yield* setThreadNotificationMute({ ...args, ctx });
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
      ctx,
    }) {
      const { postId, teamMemberId } = yield* setThreadNotificationMute({
        commentId,
        ctx,
        id,
        notificationsMuted: !receiveNotifications,
      });

      yield* ensurePostFollow({ postId, subscriberId: id, teamMemberId }).pipe(
        Effect.when(() => receiveNotifications),
      );
    }),
  ),
};
