import type { WaitingChange } from "#notifications/circleChat/types";
import { PrismaService } from "@reintersect/database";
import { activitySubjectKey } from "@reintersect/effect/schema";
import { Array, Effect, Option, pipe } from "effect";
import { settleActivityRequests } from "#activity/settleRows";
import { Notifications } from "#exports/services/notifications";
import { deleteNotificationsOfType } from "#lib/notifications/cleanup";
import { WAITING_ON_YOU_NOTIFICATION } from "#notifications/circleChat/waitingOnYou";
import { NotificationKeys } from "#notifications/utils";

const WAITING_SCHEDULING_CONCURRENCY = 5;

interface SyncWaitingNotificationsOptions {
  readonly teamId: string;
  readonly change: WaitingChange;
}

export const syncWaitingNotifications = Effect.fn("circleChat.notifications.syncWaiting")(
  function* ({ teamId, change }: SyncWaitingNotificationsOptions) {
    const db = yield* PrismaService;
    const notify = yield* Notifications;

    const waiting = yield* db.conversationMember.findMany({
      where: { teamId, postId: change.postId, waitingOn: true },
      select: { memberId: true },
    });
    const memberIds = Array.map(waiting, ({ memberId }) => memberId);
    const whyMessageId = pipe(
      Option.fromNullable(change.whyMessageId),
      Option.orElse(() => Array.head(change.evidenceMessageIds)),
    );
    const evidenceId = Option.getOrElse(whyMessageId, () => change.id);

    yield* deleteNotificationsOfType({
      notificationType: WAITING_ON_YOU_NOTIFICATION,
      deleteKey: NotificationKeys.post(change.postId),
      keepMemberIds: memberIds,
    });
    yield* settleActivityRequests({
      subjectKeys: [activitySubjectKey("conversation", change.postId)],
      settles: ({ reason }, row) =>
        reason === "waitingOnYou" && !Array.contains(memberIds, row.memberId),
    });
    yield* Effect.forEach(
      memberIds,
      (memberId) =>
        notify(WAITING_ON_YOU_NOTIFICATION, {
          payload: {
            teamId,
            postId: change.postId,
            memberId,
            changeId: change.id,
            whyMessageId: Option.getOrNull(whyMessageId),
          },
          idempotencyKey: `${change.postId}-${memberId}-${evidenceId}`,
        }),
      { concurrency: WAITING_SCHEDULING_CONCURRENCY, discard: true },
    ).pipe(Effect.when(() => change.toPhase !== "quiet"));
  },
);
