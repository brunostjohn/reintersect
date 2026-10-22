import { Duration, Effect, Option } from "effect";
import { Notifications } from "#exports/services/notifications";
import { CreateCommentNotificationsDefinition } from "#jobDefinitions/createCommentNotifications";
import { scheduleCommentMentionNotifications } from "#jobs/mentionNotificationScheduling";
import { implementJob } from "#lib/jobs/index";
import { scheduleChatInlineReply } from "#notifications/circleChat/inlineReplyScheduling";
import { markPostUnreadActivity } from "#notifications/postUnreadActivity";

const POST_ACTIVITY_NOTIFICATION_DELAY = Duration.seconds(10);

export const CreateCommentNotifications = implementJob(CreateCommentNotificationsDefinition, {
  run: Effect.fn("CreateCommentNotificationsJob.run")(function* ({
    actorId,
    commentId,
    mentionedMemberIds,
    repliesToId,
  }) {
    const notify = yield* Notifications;

    const activity = yield* markPostUnreadActivity({
      actorId,
      commentId,
      mentionedMemberIds,
    });

    const mentionRecipientIds = yield* scheduleCommentMentionNotifications({
      actorId,
      commentId,
      mentionedMemberIds,
    });
    const inlineReplyRecipientIds = yield* scheduleChatInlineReply({
      actorId,
      commentId,
      mentionedMemberIds: mentionRecipientIds,
    });
    const excludedMemberIds = [...mentionRecipientIds, ...inlineReplyRecipientIds];

    yield* Option.match(activity, {
      onNone: () => Effect.void,
      onSome: ({ eventId, postId, teamId }) =>
        notify("new-post-activity", {
          payload: {
            eventId,
            excludedMemberIds,
            postId,
            repliesToId: repliesToId ?? null,
            replyId: commentId,
            teamId,
          },
          actorId,
          delay: Duration.toMillis(POST_ACTIVITY_NOTIFICATION_DELAY),
          idempotencyKey: commentId,
        }),
    });
  }),
});
