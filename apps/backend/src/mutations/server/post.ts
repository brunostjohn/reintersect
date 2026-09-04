import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobs, CreatePostDeleteKey } from "@reintersect/background-jobs";
import { decodeUlidTime } from "@reintersect/database/ulid";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema, UlidSchema } from "@reintersect/effect/schema";
import { AnalyticsService, RecentActivity } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { TiptapContentSchema, TiptapTitleSchema } from "@reintersect/tiptap/isomorphic/validators";
import { assertPostIdValid, slugifyPostTitle } from "@reintersect/tiptap/utils";
import { builder } from "@reintersect/zero";
import { isActiveTeamMemberBySession } from "@reintersect/zero/helpers";
import {
  findLockedAccessibleTeamBySlug,
  findLockedOwnedPostByTeamSlug,
  lockPostMentionParticipants,
  PostNotificationPreferenceActionSchema,
  postClientMutators,
} from "@reintersect/zero/mutations";
import { Clock, Effect, Option, Schema } from "effect";
import { scheduleActivation } from "#marketing/scheduling";
import { schedulePostSync } from "#meilisearchSync";
import { getMentionNotificationRecipientIds } from "#mentions";
import { clampEventArgs } from "#mutations/server/createdAt";
import { schedulePushNotificationDismissals } from "#mutations/server/notifications";
import {
  recordPostMentionEvents,
  removePostMentionEventsBySource,
} from "#mutations/server/postMentions";
import { defineServerEffectMutator } from "#zero/effect/server";
import {
  associateUploads,
  deleteAssociatedUploads,
  publishDraftUploads,
  reassociateUploads,
} from "#zero/helpers/files";

export const postServerMutators = {
  clearUnreadActivity: defineServerEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
      postId: Schema.String,
      throughActivityId: UlidSchema,
    }),
    Effect.fn("post.clearUnreadActivity.server")(function* ({ args, ctx }) {
      const ids = yield* postClientMutators.clearUnreadActivity.effect({ args, ctx });

      yield* schedulePushNotificationDismissals({ ids, userId: ctx.userId });
    }),
  ),
  markUnreadActivity: defineServerEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
      postId: Schema.String,
    }),
    Effect.fn("post.markUnreadActivity.server")(function* ({ args, ctx }) {
      yield* postClientMutators.markUnreadActivity.effect({ args, ctx });
    }),
  ),
  setNotificationPreference: defineServerEffectMutator(
    Schema.Struct({
      postId: Schema.String,
      id: Cuid2Schema,
      notificationPreference: PostNotificationPreferenceActionSchema,
    }),
    Effect.fn("post.setNotificationPreference.server")(function* ({ args, ctx }) {
      yield* postClientMutators.setNotificationPreference.effect({ args, ctx });
    }),
  ),
  subscribeComments: defineServerEffectMutator(
    Schema.Struct({
      postId: Schema.String,
      id: Cuid2Schema,
      receiveNotifications: Schema.Boolean,
    }),
    Effect.fn("post.subscribeComments.server")(function* ({ args: { id, ...restArgs }, ctx }) {
      yield* postClientMutators.subscribeComments.effect({ args: { id, ...restArgs }, ctx });
    }),
  ),
  create: defineServerEffectMutator(
    Schema.Struct({
      title: TiptapTitleSchema,
      content: TiptapContentSchema,
      teamSlug: Schema.String,
      id: Schema.String,
      createdAt: Schema.Int,
      eventId: UlidSchema,
      draftId: Schema.optional(Cuid2Schema),
    }),
    Effect.fn("post.create.server")(function* ({
      args: { title, content, teamSlug, id, createdAt: rawCreatedAt, eventId: rawEventId, draftId },
      ctx: { memberId, userId, orgId },
    }) {
      const tx = yield* TransactionService;
      const analytics = yield* AnalyticsService;
      const schedule = yield* BackgroundJobs;
      const activity = yield* RecentActivity;

      const postTitle = yield* slugifyPostTitle(title);

      yield* assertPostIdValid(id, postTitle);

      const team = yield* findLockedAccessibleTeamBySlug({
        teamSlug,
        ctx: { memberId, userId, orgId },
        access: "member",
      });

      const { createdAt, eventId } = yield* clampEventArgs({
        eventId: rawEventId,
        createdAt: rawCreatedAt,
        floorMs: team.latestActivityId === null ? undefined : decodeUlidTime(team.latestActivityId),
      });

      const consumedDraft = yield* Option.match(Option.fromNullable(draftId), {
        onNone: () => Effect.succeed(Option.none<{ id: string }>()),
        onSome: (ownedDraftId) =>
          tx
            .run(
              builder.postDraft
                .where("id", "=", ownedDraftId)
                .where("memberId", "=", memberId)
                .one(),
            )
            .pipe(Effect.map(Option.fromNullable)),
      });

      yield* postClientMutators.create.effect({
        args: { title, content, teamSlug, id, createdAt, eventId, draftId },
        ctx: { memberId, userId, orgId },
      });

      yield* lockPostMentionParticipants({
        sourcePostId: id,
        content,
        ctx: { memberId, userId, orgId },
      });

      const teamMember = yield* tx
        .run(
          isActiveTeamMemberBySession({ memberId, userId, orgId })(builder.teamMember)
            .where("teamId", "=", team.id)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.teamMessageBoardPostSubscriber.insert({
        id: createId(),
        postId: id,
        teamMemberId: teamMember.id,
        notificationPreference: "following",
        receiveNotifications: true,
        hasUnreadActivity: false,
      });

      yield* Option.match(consumedDraft, {
        onNone: () => associateUploads(memberId, "Post", id, content),
        onSome: (draft) =>
          publishDraftUploads({ memberId, draftId: draft.id, postId: id, content }),
      });

      yield* recordPostMentionEvents({
        sourcePostId: id,
        content,
        ctx: { memberId, userId, orgId },
      });

      const session = analytics.sessionFromCtx({ memberId, userId, orgId }, { circleId: team.id });
      const mentionedMemberIds = getMentionNotificationRecipientIds(content);
      const firstPostAt = yield* Clock.currentTimeMillis;

      yield* defer(
        session.capture("message_board_post_created", {
          post_id: id,
          from_draft: Option.isSome(consumedDraft),
          $set_once: { first_post_at: new Date(firstPostAt) },
        }),
      );

      yield* defer(
        schedulePostSync(id),
        schedule("create-ai-summary-and-notify", {
          payload: {
            teamId: team.id,
            postId: id,
            userId,
            orgId,
            mentionedMemberIds,
          },
          idempotencyKey: id,
          attempts: 3,
          backoff: { type: "exponential", delay: 1000, jitter: 0.2 },
        }),
      );

      yield* defer(scheduleActivation("posted", userId));
      yield* defer(activity.record(memberId, { kind: "postCreated", postId: id }));
    }),
  ),
  delete: defineServerEffectMutator(
    Schema.Struct({
      postId: Schema.String,
      teamSlug: Schema.String,
    }),
    Effect.fn("post.delete.server")(function* ({
      args: { postId, teamSlug },
      ctx: { memberId, userId, orgId },
    }) {
      const tx = yield* TransactionService;
      const schedule = yield* BackgroundJobs;
      const analytics = yield* AnalyticsService;

      const { team } = yield* findLockedOwnedPostByTeamSlug({
        postId,
        teamSlug,
        ctx: { memberId, userId, orgId },
      });

      const comments = yield* tx.run(
        builder.teamMessageBoardPostComment.where("postId", "=", postId),
      );
      const commentIds = comments.map((c) => c.id);

      yield* removePostMentionEventsBySource(postId);

      yield* postClientMutators.delete.effect({
        args: { postId, teamSlug },
        ctx: { memberId, userId, orgId },
      });

      yield* deleteAssociatedUploads("Post", postId);
      yield* deleteAssociatedUploads("Comment", commentIds).pipe(
        Effect.when(() => commentIds.length > 0),
      );

      const session = analytics.sessionFromCtx({ memberId, userId, orgId }, { circleId: team.id });
      yield* defer(
        session.capture("message_board_post_deleted", {
          post_id: postId,
        }),
      );

      yield* defer(
        schedule("remove-notifications", {
          payload: { deleteKey: CreatePostDeleteKey(postId) },
          idempotencyKey: postId,
        }),
      );

      yield* schedulePostSync(postId).pipe(defer);
    }),
  ),
  edit: defineServerEffectMutator(
    Schema.Struct({
      id: Schema.String,
      title: TiptapTitleSchema,
      content: TiptapContentSchema,
    }),
    Effect.fn("post.edit.server")(function* ({
      args: { id, title, content },
      ctx: { memberId, ...restCtx },
    }) {
      const activity = yield* RecentActivity;

      yield* lockPostMentionParticipants({
        sourcePostId: id,
        content,
        ctx: { memberId, ...restCtx },
      });

      yield* postClientMutators.edit.effect({
        args: { id, title, content },
        ctx: { memberId, ...restCtx },
      });

      yield* recordPostMentionEvents({
        sourcePostId: id,
        content,
        ctx: { memberId, ...restCtx },
      });

      yield* reassociateUploads(memberId, "Post", id, content);

      yield* defer(schedulePostSync(id));
      yield* defer(activity.record(memberId, { kind: "postEdited", postId: id }));
    }),
  ),
};
