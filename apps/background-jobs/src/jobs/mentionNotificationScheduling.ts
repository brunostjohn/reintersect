import { Array, Effect } from "effect";
import {
  MAX_MENTION_RECIPIENTS,
  MENTION_SCHEDULING_CONCURRENCY,
} from "#exports/mentionNotifications";
import { Notifications } from "#exports/services/notifications";

interface SchedulePostMentionNotificationsOptions {
  actorId: string;
  mentionedMemberIds: readonly string[];
  postId: string;
}

export const schedulePostMentionNotifications = Effect.fn(
  "mentionNotificationScheduling.schedulePostMentions",
)(function* ({ actorId, mentionedMemberIds, postId }: SchedulePostMentionNotificationsOptions) {
  const notify = yield* Notifications;
  const recipientIds = Array.take(mentionedMemberIds, MAX_MENTION_RECIPIENTS);

  yield* Effect.annotateCurrentSpan({ actorId, mentionedMemberIds: recipientIds, postId });
  yield* Effect.forEach(
    recipientIds,
    (mentionedMemberId) =>
      notify("person-mentioned-in-post", {
        payload: { postId, mentionedMemberId },
        actorId,
        idempotencyKey: `post-${postId}-${mentionedMemberId}`,
      }),
    { concurrency: MENTION_SCHEDULING_CONCURRENCY, discard: true },
  );
  return recipientIds;
});

interface ScheduleCommentMentionNotificationsOptions {
  actorId: string;
  commentId: string;
  mentionedMemberIds: readonly string[];
}

export const scheduleCommentMentionNotifications = Effect.fn(
  "mentionNotificationScheduling.scheduleCommentMentions",
)(function* ({
  actorId,
  commentId,
  mentionedMemberIds,
}: ScheduleCommentMentionNotificationsOptions) {
  const notify = yield* Notifications;
  const recipientIds = Array.take(mentionedMemberIds, MAX_MENTION_RECIPIENTS);

  yield* Effect.annotateCurrentSpan({ actorId, commentId, mentionedMemberIds: recipientIds });
  yield* Effect.forEach(
    recipientIds,
    (mentionedMemberId) =>
      notify("person-mentioned-in-comment", {
        payload: { commentId, mentionedMemberId },
        actorId,
        idempotencyKey: `comment-${commentId}-${mentionedMemberId}`,
      }),
    { concurrency: MENTION_SCHEDULING_CONCURRENCY, discard: true },
  );
  return recipientIds;
});
