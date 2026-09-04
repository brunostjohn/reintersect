import type { NotificationDeliveryEncoded } from "@reintersect/effect/schema";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { normalizeNotificationType } from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { Clock, Effect, Option, Schema } from "effect";

interface CaptureSentNotificationOptions {
  delivery: Pick<
    NotificationDeliveryEncoded,
    "id" | "memberId" | "organizationId" | "notificationType" | "data"
  >;
  userId: string;
}

export const captureSentNotification = Effect.fn("notifications.captureSent")(function* ({
  delivery,
  userId,
}: CaptureSentNotificationOptions) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  yield* Effect.gen(function* () {
    const acceptedAt = new Date(yield* Clock.currentTimeMillis);
    if (Schema.is(Schema.Struct({ ephemeral: Schema.Literal(true) }))(delivery.data)) {
      yield* analytics.capture({
        event: "notification_sent",
        timestamp: acceptedAt,
        subject: { userId, memberId: delivery.memberId, orgId: delivery.organizationId },
        properties: {
          notification_id: delivery.id,
          notification_type: normalizeNotificationType(delivery.notificationType),
          channel: "web_push",
          ephemeral: true,
        },
      });
      return;
    }

    yield* db.$executeRaw(Prisma.sql`
      UPDATE "Notification"
      SET "deliveredAt" = ARRAY[${acceptedAt}::timestamp]
      WHERE "id" = ${delivery.id} AND "memberId" = ${delivery.memberId}
        AND COALESCE(cardinality("deliveredAt"), 0) = 0
    `);
    const row = yield* db.notification.findUnique({
      where: { id: delivery.id },
      select: { deliveredAt: true },
    });
    const timestamp = Option.fromNullable(row?.deliveredAt[0]);
    if (Option.isNone(timestamp)) return;

    yield* analytics.capture({
      event: "notification_sent",
      timestamp: timestamp.value,
      subject: { userId, memberId: delivery.memberId, orgId: delivery.organizationId },
      properties: {
        notification_id: delivery.id,
        notification_type: normalizeNotificationType(delivery.notificationType),
        channel: "web_push",
        ephemeral: false,
        $insert_id: `notification_sent:${delivery.id}:web_push`,
      },
    });
  }).pipe(Effect.catchAllCause(() => Effect.void));
});
