import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { AnalyticsTestLayer, PosthogTest } from "@reintersect/effect/test";
import { Effect, Layer, Ref, TestClock } from "effect";
import { captureSentNotification } from "./notificationSent";

const delivery = {
  data: {},
  id: "notification",
  memberId: "member",
  organizationId: "org",
  notificationType: "new-direct-message",
};
const storedNotification = Layer.effect(
  PrismaService,
  Effect.gen(function* () {
    const deliveredAt = yield* Ref.make<readonly Date[]>([]);
    return {
      $executeRaw: ({ values }: { values: readonly [Date, ...unknown[]] }) =>
        Ref.modify(deliveredAt, (dates) => (dates.length === 0 ? [1, [values[0]]] : [0, dates])),
      notification: {
        findUnique: () =>
          Ref.get(deliveredAt).pipe(Effect.map((dates) => ({ deliveredAt: dates }))),
      },
    } as never;
  }),
);
const services = Layer.mergeAll(storedNotification, AnalyticsTestLayer);

describe("provider accepted notification analytics", () => {
  it.effect("retains the first acceptance timestamp across repeated deliveries", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      yield* captureSentNotification({ delivery, userId: "recipient" });
      yield* TestClock.adjust("1 second");
      yield* captureSentNotification({ delivery, userId: "recipient" });
      const events = yield* posthog.getCapturedEvents;
      expect(events).toHaveLength(2);
      expect(events[0]?.timestamp).toEqual(new Date(0));
      expect(events[1]?.timestamp).toEqual(events[0]?.timestamp);
      expect(events[1]?.properties?.$insert_id).toBe(events[0]?.properties?.$insert_id);
      expect(events[0]).toMatchObject({
        distinctId: "recipient",
        event: "notification_sent",
        properties: { notification_id: "notification", channel: "web_push" },
      });
    }).pipe(Effect.provide(services)),
  );

  it.effect("retains acceptance when capture fails so a retry uses the same timestamp", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      yield* posthog.failCaptures;
      yield* captureSentNotification({ delivery, userId: "recipient" });
      yield* TestClock.adjust("1 second");
      yield* posthog.resetFailures;
      yield* captureSentNotification({ delivery, userId: "recipient" });
      expect(yield* posthog.getCapturedEvents).toMatchObject([{ timestamp: new Date(0) }]);
    }).pipe(Effect.provide(services)),
  );
});

it.effect("captures each provider-accepted ephemeral attempt without a durable insertion key", () =>
  Effect.gen(function* () {
    const posthog = yield* PosthogTest;
    const db = yield* PrismaService;

    const ephemeral = { ...delivery, data: { ephemeral: true } };
    yield* captureSentNotification({ delivery: ephemeral, userId: "recipient" });
    yield* TestClock.adjust("1 second");
    yield* captureSentNotification({ delivery: ephemeral, userId: "recipient" });
    const events = yield* posthog.getCapturedEvents;
    expect(events).toHaveLength(2);
    expect(events.map(({ timestamp }) => timestamp)).toEqual([new Date(0), new Date(1000)]);
    for (const event of events) {
      expect(event.event).toBe("notification_sent");
      expect(event.properties?.ephemeral).toBe(true);
      expect(event.properties).not.toHaveProperty("$insert_id");
    }
    expect(
      yield* db.notification.findUnique({
        where: { id: delivery.id },
        select: { deliveredAt: true },
      }),
    ).toEqual({ deliveredAt: [] });
  }).pipe(Effect.provide(services)),
);
