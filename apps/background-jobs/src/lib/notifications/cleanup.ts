import type { NotificationKey } from "@reintersect/effect/schema";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, pipe, Record } from "effect";
import { settleActivityForDeleteKeys } from "#activity/deleteKeySettlements";
import { activityInstalled } from "./activityGate";
import { removeActivityBySourceKeys } from "./activityWriter";
import { queuePushNotificationDismissals } from "./pushDismissals";

interface DeleteMatchingNotificationsOptions {
  createdBefore?: Date;
  deleteKeys?: ReadonlyArray<NotificationKey>;
  memberId?: string;
  notificationType?: string;
  keepMemberIds?: ReadonlyArray<string>;
}

const deleteMatchingNotifications = Effect.fn("deleteMatchingNotifications")(function* ({
  createdBefore,
  deleteKeys,
  memberId,
  notificationType,
  keepMemberIds,
}: DeleteMatchingNotificationsOptions) {
  const db = yield* PrismaService;

  const notifications = yield* db.notification.findMany({
    where: {
      memberId,
      notificationType,
      ...(keepMemberIds ? { NOT: { memberId: { in: Array.fromIterable(keepMemberIds) } } } : {}),
      ...(createdBefore ? { createdAt: { lte: createdBefore } } : {}),
      ...(deleteKeys ? { deleteKeys: { hasSome: Array.fromIterable(deleteKeys) } } : {}),
    },
    select: {
      id: true,
      memberId: true,
      member: {
        select: {
          userId: true,
        },
      },
    },
  });

  yield* Effect.annotateCurrentSpan({ count: notifications.length });

  if (notifications.length === 0) return [];

  const notificationIds = pipe(
    notifications,
    Array.map(({ id }) => id),
  );
  const notificationsByUser = pipe(
    notifications,
    Array.groupBy(({ member }) => member.userId),
    Record.toEntries,
  );

  yield* db.notification.deleteMany({
    where: {
      id: {
        in: notificationIds,
      },
    },
  });
  yield* removeActivityBySourceKeys({
    memberIds: Array.dedupe(Array.map(notifications, (notification) => notification.memberId)),
    sourceKeys: notificationIds,
  }).pipe(Effect.whenEffect(activityInstalled));

  yield* Effect.log({ notificationIds }, "Deleted notifications");

  yield* Effect.forEach(
    notificationsByUser,
    ([userId, userNotifications]) =>
      queuePushNotificationDismissals(
        userId,
        pipe(
          userNotifications,
          Array.map(({ id }) => id),
        ),
      ).pipe(
        Effect.catchAll(() =>
          Effect.logError("Failed to queue deleted push notification dismissals", {
            notificationCount: userNotifications.length,
            userId,
          }),
        ),
      ),
    { discard: true },
  );

  return notificationIds;
});

export const deleteNotificationsByDeleteKeyForAllMembers = Effect.fn(
  "deleteNotificationsByDeleteKeyForAllMembers",
)(function* (deleteKeyOrKeys: NotificationKey | ReadonlyArray<NotificationKey>) {
  const deleteKeys = Array.ensure(deleteKeyOrKeys);

  if (Array.isEmptyReadonlyArray(deleteKeys)) return [];

  const notificationIds = yield* deleteMatchingNotifications({ deleteKeys });

  yield* settleActivityForDeleteKeys(deleteKeys);

  return notificationIds;
});

interface DeleteMemberNotificationsByDeleteKeyOptions {
  createdBefore: Date;
  deleteKey: NotificationKey;
  memberId: string;
}

export const deleteMemberNotificationsByDeleteKey = Effect.fn(
  "deleteMemberNotificationsByDeleteKey",
)(function* ({ createdBefore, deleteKey, memberId }: DeleteMemberNotificationsByDeleteKeyOptions) {
  return yield* deleteMatchingNotifications({ memberId, deleteKeys: [deleteKey], createdBefore });
});

export const deleteMemberNotifications = Effect.fn("deleteMemberNotifications")(function* (
  memberId: string,
  createdBefore: Date,
) {
  return yield* deleteMatchingNotifications({ memberId, createdBefore });
});

interface DeleteNotificationsOfTypeOptions {
  notificationType: string;
  deleteKey: NotificationKey;
  keepMemberIds: ReadonlyArray<string>;
}

export const deleteNotificationsOfType = Effect.fn("deleteNotificationsOfType")(function* ({
  notificationType,
  deleteKey,
  keepMemberIds,
}: DeleteNotificationsOfTypeOptions) {
  return yield* deleteMatchingNotifications({
    notificationType,
    deleteKeys: [deleteKey],
    keepMemberIds,
  });
});
