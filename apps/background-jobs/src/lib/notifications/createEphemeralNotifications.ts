import type { Notification as NotificationRow } from "@reintersect/effect/schema";
import type { PushBadgeDefinition } from "./badge";
import type { Notification } from "./types";
import { Array, Clock, Effect, pipe } from "effect";
import { sendExpoNotificationPushes } from "./expoPush";
import { resolveFocusedMembers } from "./focusedMembers";
import { createNotificationDeliveries, publishNotifications } from "./util";
import { sendNewNotificationPushes } from "./webPush";

export const createEphemeralNotifications = Effect.fn("notifications.createEphemeralNotifications")(
  function* (
    memberIds: ReadonlyArray<string>,
    {
      body,
      subject,
      richSubject,
      richBody,
      avatar,
      redirectUrl,
      data,
      ephemeralId,
      notificationType,
      primaryAction,
      secondaryAction,
      tags,
      deleteKeys,
      readKeys,
      badge,
    }: Notification & {
      ephemeralId: string;
      notificationType: string;
      badge?: PushBadgeDefinition | undefined;
    },
  ) {
    const now = new Date(yield* Clock.currentTimeMillis);
    const notifications = pipe(
      memberIds,
      Array.map(
        (memberId): NotificationRow => ({
          id: ephemeralId,
          memberId,
          subject,
          body,
          richSubject: richSubject ?? null,
          richBody: richBody ?? null,
          isRead: false,
          isArchived: false,
          isSnoozed: false,
          snoozedUntil: null,
          deliveredAt: [],
          createdAt: now,
          updatedAt: now,
          readAt: null,
          firstSeenAt: null,
          archivedAt: null,
          avatar: avatar ?? null,
          primaryActionLabel: primaryAction?.label ?? null,
          primaryActionUrl: primaryAction?.url ?? null,
          secondaryActionLabel: secondaryAction?.label ?? null,
          secondaryActionUrl: secondaryAction?.url ?? null,
          tags,
          deleteKeys,
          readKeys,
          data: {
            ...data,
            ephemeral: true,
          },
          redirectUrl: redirectUrl ?? null,
          notificationType,
        }),
      ),
    );
    const deliveries = yield* createNotificationDeliveries(notifications);

    yield* publishNotifications(deliveries);
    yield* sendNewNotificationPushes(deliveries);
    const suppressedMemberIds = yield* resolveFocusedMembers(deliveries);
    yield* sendExpoNotificationPushes(
      deliveries.map((delivery) => ({ ...delivery, actor: data.actor })),
      { badge, suppressedMemberIds },
    );
  },
);
