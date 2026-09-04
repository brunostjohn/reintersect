import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { AnalyticsTestLayer, PosthogTest } from "@reintersect/effect/test";
import { Effect, Layer } from "effect";
import { captureCreatedNotifications } from "./notificationAnalytics";

const recipients = Layer.succeed(PrismaService, {
  member: {
    findMany: () =>
      Effect.succeed([
        { id: "recipient-member", userId: "recipient-user", organizationId: "workspace" },
      ]),
  },
} as never);
const services = Layer.mergeAll(recipients, AnalyticsTestLayer);
const notification = {
  createdAt: new Date("2026-09-04T10:00:00Z"),
  id: "notification",
  memberId: "recipient-member",
  notificationType: "new-direct-message",
};

describe("notification creation analytics", () => {
  it.effect(
    "attributes committed rows to recipients with stable deduplication and closed properties",
    () =>
      Effect.gen(function* () {
        const posthog = yield* PosthogTest;

        yield* captureCreatedNotifications([notification]);
        yield* captureCreatedNotifications([notification]);
        const events = yield* posthog.getCapturedEvents;
        expect(events).toHaveLength(2);
        expect(events[0]).toMatchObject({
          timestamp: notification.createdAt,
          event: "notification_created",
          distinctId: "recipient-user",
          properties: {
            notification_id: "notification",
            notification_type: "new-direct-message",
            $insert_id: "notification_created:notification",
            member_id: "recipient-member",
          },
        });
        expect(events[1]?.properties?.$insert_id).toBe(events[0]?.properties?.$insert_id);
      }).pipe(Effect.provide(services)),
  );

  it.effect("isolates analytics delivery failures", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* posthog.failCaptures;
      yield* captureCreatedNotifications([notification]);
      expect(yield* posthog.getCapturedEvents).toEqual([]);
    }).pipe(Effect.provide(services)),
  );
});
