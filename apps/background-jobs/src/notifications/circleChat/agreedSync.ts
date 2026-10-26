import type { AgreedChange } from "#notifications/circleChat/types";
import { AGREEMENT_HOLD } from "@reintersect/chat-structuring/status";
import { activitySubjectKey } from "@reintersect/effect/schema";
import { Clock, Duration, Effect, Option } from "effect";
import { settleActivityRequests } from "#activity/settleRows";
import { Notifications } from "#exports/services/notifications";
import { deleteNotificationsOfType } from "#lib/notifications/cleanup";
import { AGREED_NOTIFICATION } from "#notifications/circleChat/agreed";
import { NotificationKeys } from "#notifications/utils";

interface SyncAgreedNotificationsOptions {
  readonly teamId: string;
  readonly change: AgreedChange;
}

export const syncAgreedNotifications = Effect.fn("circleChat.notifications.syncAgreed")(function* ({
  teamId,
  change,
}: SyncAgreedNotificationsOptions) {
  const notify = yield* Notifications;

  const now = yield* Clock.currentTimeMillis;

  if (change.toPhase === "agreed") {
    const agreedAt = Option.getOrElse(
      Option.map(Option.fromNullable(change.card.agreedAt), (at) => at.getTime()),
      () => now,
    );

    yield* notify(AGREED_NOTIFICATION, {
      payload: { teamId, postId: change.postId, changeId: change.id },
      idempotencyKey: `${change.postId}-${change.id}`,
      delay: Math.max(0, agreedAt + Duration.toMillis(AGREEMENT_HOLD) - now),
    });
    return;
  }

  yield* Effect.all([
    deleteNotificationsOfType({
      notificationType: AGREED_NOTIFICATION,
      deleteKey: NotificationKeys.post(change.postId),
      keepMemberIds: [],
    }),
    settleActivityRequests({
      subjectKeys: [activitySubjectKey("conversation", change.postId)],
      settles: ({ reason }) => reason === "agreed",
    }),
  ]).pipe(Effect.when(() => change.fromPhase === "agreed"));
});
