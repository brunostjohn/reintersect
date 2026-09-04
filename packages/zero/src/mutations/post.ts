import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema, NotificationKeys, UlidSchema } from "@reintersect/effect/schema";
import { Clock, Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { isActiveTeamMemberBySession, type SessionCtx } from "#helpers/index";
import { maxActivityId } from "#mutations/activity";
import {
  findLockedAccessiblePost,
  findLockedAccessibleTeamBySlug,
  findLockedOwnedPostByTeamSlug,
} from "#mutations/lockedEntities";
import { canonicalPostNotificationFields } from "#mutations/notificationPreferences";
import { markNotificationsReadByReadKey } from "#mutations/notifications";
import { adjustLockedTeamCounters, assertPostOwnership } from "#mutations/post.utils";
import { postDraftClientMutators } from "#mutations/postDraft";
import {
  type PostNotificationPreferenceAction,
  PostNotificationPreferenceActionSchema,
} from "#mutations/types";

interface SetPostNotificationPreferenceOptions {
  ctx: SessionCtx;
  id: string;
  notificationPreference: PostNotificationPreferenceAction;
  postId: string;
}

interface FindPostSubscriberOptions {
  ctx: SessionCtx;
  postId: string;
}

const findPostSubscriber = Effect.fn("post.findSubscriber.client")(function* ({
  ctx,
  postId,
}: FindPostSubscriberOptions) {
  const tx = yield* TransactionService;

  const post = yield* findLockedAccessiblePost({ postId, ctx });
  const teamMember = yield* tx
    .run(
      isActiveTeamMemberBySession(ctx)(builder.teamMember).where("teamId", "=", post.teamId).one(),
    )
    .pipe(Effect.andThen(Option.fromNullable));
  const subscriber = yield* tx
    .run(
      builder.teamMessageBoardPostSubscriber
        .where("postId", "=", postId)
        .where("teamMemberId", "=", teamMember.id)
        .one(),
    )
    .pipe(Effect.map(Option.fromNullable));

  return { subscriber, teamMemberId: teamMember.id };
});

const setPostNotificationPreference = Effect.fn("post.setNotificationPreference.client")(
  function* ({ ctx, id, notificationPreference, postId }: SetPostNotificationPreferenceOptions) {
    const tx = yield* TransactionService;
    const { subscriber, teamMemberId } = yield* findPostSubscriber({ ctx, postId });
    const notificationFields = canonicalPostNotificationFields(notificationPreference);

    yield* Option.match(subscriber, {
      onSome: (existing) => {
        if (
          existing.notificationPreference === notificationFields.notificationPreference &&
          existing.receiveNotifications === notificationFields.receiveNotifications
        ) {
          return Effect.void;
        }

        return tx.mutate.teamMessageBoardPostSubscriber.update({
          id: existing.id,
          ...notificationFields,
        });
      },
      onNone: () =>
        tx.mutate.teamMessageBoardPostSubscriber.insert({
          id,
          postId,
          teamMemberId,
          ...notificationFields,
          hasUnreadActivity: false,
        }),
    });
  },
);

interface ClearPostUnreadActivityOptions {
  ctx: SessionCtx;
  id: string;
  postId: string;
  throughActivityId: string;
}

const clearPostUnreadActivity = Effect.fn("post.clearUnreadActivity.client")(function* ({
  ctx,
  id,
  postId,
  throughActivityId,
}: ClearPostUnreadActivityOptions) {
  const tx = yield* TransactionService;
  const subscriberState = yield* Effect.optionFromOptional(findPostSubscriber({ ctx, postId }));
  if (Option.isNone(subscriberState)) return false;

  const feedEvent = yield* tx
    .run(builder.teamMessageBoardEvent.where("postId", "=", postId).one())
    .pipe(Effect.map(Option.fromNullable));
  if (Option.isNone(feedEvent)) return false;

  const { subscriber, teamMemberId } = subscriberState.value;
  const currentActivityId = feedEvent.value.activitySortPath;
  if (currentActivityId === null || currentActivityId > throughActivityId) return false;

  yield* Option.match(subscriber, {
    onNone: () =>
      tx.mutate.teamMessageBoardPostSubscriber.insert({
        id,
        postId,
        teamMemberId,
        ...canonicalPostNotificationFields("default"),
        hasUnreadActivity: false,
        lastSeenActivityId: currentActivityId,
      }),
    onSome: (existing) => {
      if (!existing.hasUnreadActivity && existing.lastSeenActivityId === currentActivityId) {
        return Effect.void;
      }

      return tx.mutate.teamMessageBoardPostSubscriber.update({
        id: existing.id,
        hasUnreadActivity: false,
        lastSeenActivityId: maxActivityId(existing.lastSeenActivityId, currentActivityId),
      });
    },
  });

  return true;
});

interface MarkPostUnreadActivityOptions {
  ctx: SessionCtx;
  id: string;
  postId: string;
}

const markPostUnreadActivity = Effect.fn("post.markUnreadActivity.client")(function* ({
  ctx,
  id,
  postId,
}: MarkPostUnreadActivityOptions) {
  const tx = yield* TransactionService;
  const { subscriber, teamMemberId } = yield* findPostSubscriber({ ctx, postId });

  yield* Option.match(subscriber, {
    onNone: () =>
      tx.mutate.teamMessageBoardPostSubscriber.insert({
        id,
        postId,
        teamMemberId,
        ...canonicalPostNotificationFields("default"),
        hasUnreadActivity: true,
      }),
    onSome: (existing) =>
      tx.mutate.teamMessageBoardPostSubscriber
        .update({ id: existing.id, hasUnreadActivity: true })
        .pipe(Effect.unless(() => existing.hasUnreadActivity)),
  });
});

export const postClientMutators = {
  clearUnreadActivity: defineEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
      postId: Schema.String,
      throughActivityId: UlidSchema,
    }),
    Effect.fn("post.clearUnreadActivity.clientMutator")(function* ({ args, ctx }) {
      const cleared = yield* clearPostUnreadActivity({ ...args, ctx });
      if (!cleared) return [];

      return yield* markNotificationsReadByReadKey({
        ctx,
        readKey: NotificationKeys.post(args.postId),
      });
    }),
  ),
  markUnreadActivity: defineEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
      postId: Schema.String,
    }),
    Effect.fn("post.markUnreadActivity.clientMutator")(function* ({ args, ctx }) {
      yield* markPostUnreadActivity({ ...args, ctx });
    }),
  ),
  setNotificationPreference: defineEffectMutator(
    Schema.Struct({
      postId: Schema.String,
      id: Schema.String,
      notificationPreference: PostNotificationPreferenceActionSchema,
    }),
    Effect.fn("post.setNotificationPreference.clientMutator")(function* ({ args, ctx }) {
      yield* setPostNotificationPreference({ ...args, ctx });
    }),
  ),
  subscribeComments: defineEffectMutator(
    Schema.Struct({
      postId: Schema.String,
      id: Schema.String,
      receiveNotifications: Schema.Boolean,
    }),
    Effect.fn("post.subscribeComments.client")(function* ({
      args: { postId, id, receiveNotifications },
      ctx,
    }) {
      yield* setPostNotificationPreference({
        ctx,
        id,
        postId,
        notificationPreference: receiveNotifications ? "following" : "muted",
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
      draftId: Schema.optional(Cuid2Schema),
    }),
    Effect.fn("post.create.client")(function* ({
      args: { title, content, teamSlug, id, createdAt, eventId, draftId },
      ctx,
    }) {
      const tx = yield* TransactionService;

      const team = yield* findLockedAccessibleTeamBySlug({
        teamSlug,
        ctx,
        access: "member",
      });

      yield* tx.mutate.teamMessageBoardPost.insert({
        id,
        title,
        content,
        teamId: team.id,
        authorId: ctx.memberId,
        createdAt,
        updatedAt: createdAt,
        commentCount: 0,
        eventCount: 0,
        seeded: false,
      });

      yield* tx.mutate.teamMessageBoardEvent.insert({
        id: eventId,
        teamId: team.id,
        postId: id,
        sortPath: eventId,
        activitySortPath: eventId,
      });

      yield* tx.mutate.teamMessageBoardActivity.insert({
        id: eventId,
        createdAt,
        teamId: team.id,
        postId: id,
        actorMemberId: ctx.memberId,
      });

      yield* adjustLockedTeamCounters({
        teamId: team.id,
        postDelta: 1,
        eventDelta: 1,
        activityId: eventId,
      });

      yield* Option.match(Option.fromNullable(draftId), {
        onNone: () => Effect.void,
        onSome: (consumedDraftId) =>
          postDraftClientMutators.delete.effect({ args: { id: consumedDraftId }, ctx }),
      });
    }),
  ),
  delete: defineEffectMutator(
    Schema.Struct({
      postId: Schema.String,
      teamSlug: Schema.String,
    }),
    Effect.fn("post.delete.client")(function* ({ args: { postId, teamSlug }, ctx }) {
      const tx = yield* TransactionService;

      const { team } = yield* findLockedOwnedPostByTeamSlug({ postId, teamSlug, ctx });

      const feedEventMaybe = yield* tx
        .run(builder.teamMessageBoardEvent.where("postId", "=", postId).one())
        .pipe(Effect.map(Option.fromNullable));

      yield* Option.match(feedEventMaybe, {
        onNone: () => Effect.void,
        onSome: (feedEvent) => tx.mutate.teamMessageBoardEvent.delete({ id: feedEvent.id }),
      });

      yield* tx.mutate.teamMessageBoardPost.delete({
        id: postId,
      });

      yield* adjustLockedTeamCounters({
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
    Effect.fn("post.edit.client")(function* ({ args: { id, title, content }, ctx }) {
      yield* assertPostOwnership(id, ctx);

      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      yield* tx.mutate.teamMessageBoardPost.update({
        id,
        title,
        content,
        editedAt: now,
        updatedAt: now,
      });
    }),
  ),
};
