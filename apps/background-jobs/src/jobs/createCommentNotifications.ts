import { Effect, Schema } from "effect";
import { Notifications } from "#exports/services/notifications";
import { scheduleCommentMentionNotifications } from "#jobs/mentionNotificationScheduling";
import { createJob } from "#lib/jobs/index";
import { markPostUnreadActivity } from "#notifications/postUnreadActivity";

export const CreateCommentNotifications = createJob({
  id: "create-comment-notifications",
  payload: Schema.Struct({
    actorId: Schema.String,
    commentId: Schema.String,
    mentionedMemberIds: Schema.Array(Schema.String),
    repliesToId: Schema.optional(Schema.String),
  }),
  run: Effect.fn("CreateCommentNotificationsJob.run")(function* ({
    actorId,
    commentId,
    mentionedMemberIds,
    repliesToId,
  }) {
    const notify = yield* Notifications;

    const { eventId, postId, teamId } = yield* markPostUnreadActivity({
      actorId,
      commentId,
      mentionedMemberIds,
    });

    const excludedMemberIds = yield* scheduleCommentMentionNotifications({
      actorId,
      commentId,
      mentionedMemberIds,
    });

    yield* notify("new-post-activity", {
      payload: {
        eventId,
        excludedMemberIds,
        postId,
        repliesToId: repliesToId ?? null,
        replyId: commentId,
        teamId,
      },
      actorId,
      idempotencyKey: commentId,
    });
  }),
});
