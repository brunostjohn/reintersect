import type { Notification as NotificationRow } from "@reintersect/effect/schema";
import type { ActivityPushPolicy } from "./activityPush";
import type { PushBadgeDefinition } from "./badge";
import type { Notification } from "./types";
import { Array, Clock, Effect, pipe } from "effect";
import { createNotificationDeliveries, sendNotificationAlerts } from "./util";

interface EphemeralNotificationInput extends Notification {
  readonly ephemeralId: string;
  readonly notificationType: string;
  readonly badge?: PushBadgeDefinition | undefined;
  readonly pushPolicy: ActivityPushPolicy;
}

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
      pushPolicy,
    }: EphemeralNotificationInput,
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

    yield* sendNotificationAlerts({ deliveries, pushPolicy, badge, actor: data.actor });
  },
);
