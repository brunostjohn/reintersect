import { Effect, Match, Schema } from "effect";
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

    yield* markPostUnreadActivity({ actorId, commentId, mentionedMemberIds });

    const excludedMemberIds = yield* scheduleCommentMentionNotifications({
      actorId,
      commentId,
      mentionedMemberIds,
    });

    yield* Match.value(repliesToId).pipe(
      Match.when(Match.string, (parentReplyId) =>
        notify("new-post-subreply", {
          payload: { excludedMemberIds, replyId: commentId, repliesToId: parentReplyId },
          actorId,
          idempotencyKey: commentId,
        }),
      ),
      Match.orElse(() =>
        notify("new-post-reply", {
          payload: { excludedMemberIds, replyId: commentId },
          actorId,
          idempotencyKey: commentId,
        }),
      ),
    );
  }),
});
