import type { NotificationEncoded } from "@reintersect/effect/schema";
import { PrismaService } from "@reintersect/database";
import { normalizeNotificationType } from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { Effect } from "effect";

export const captureCreatedNotifications = Effect.fn("notifications.captureCreated")(function* (
  notifications: ReadonlyArray<
    Pick<NotificationEncoded, "id" | "memberId" | "notificationType" | "createdAt">
  >,
) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  if (notifications.length === 0) return;

  yield* Effect.gen(function* () {
    const members = yield* db.member.findMany({
      where: { id: { in: notifications.map(({ memberId }) => memberId) } },
      select: { id: true, userId: true, organizationId: true },
    });
    yield* Effect.forEach(notifications, (notification) => {
      const member = members.find(({ id }) => id === notification.memberId);
      if (!member) return Effect.void;

      return analytics.capture({
        event: "notification_created",
        timestamp: notification.createdAt,
        subject: { userId: member.userId, memberId: member.id, orgId: member.organizationId },
        properties: {
          notification_id: notification.id,
          notification_type: normalizeNotificationType(notification.notificationType),
          $insert_id: `notification_created:${notification.id}`,
        },
      });
    });
  }).pipe(Effect.catchAllCause(() => Effect.void));
});
