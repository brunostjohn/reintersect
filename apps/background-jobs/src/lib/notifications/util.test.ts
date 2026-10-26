import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { AnalyticsTestLayer, WebPushTestLayer } from "@reintersect/effect/test";
import { Effect, Layer } from "effect";
import { parse } from "superjson";
import { afterEach, vi } from "vitest";
import { createNotifications, publishNotifications } from "./util";

const sentryMock = vi.hoisted(() => ({ captureException: vi.fn() }));
const webPushMock = vi.hoisted(() => ({ sendNewNotificationPushes: vi.fn() }));

vi.mock("@sentry/bun", () => sentryMock);
vi.mock(
  "#activity/notificationSignals",
  async () => (await import("#testFixtures/activitySignals")).everyRecipientNeedsYou,
);
vi.mock("./webPush", async () => {
  const { Effect: EffectModule } = await import("effect");

  return {
    sendNewNotificationPushes: (deliveries: unknown[]) =>
      EffectModule.sync(() => webPushMock.sendNewNotificationPushes(deliveries)),
  };
});

const NEEDS_BOTH = [{ memberId: "alerted-member" }, { memberId: "muted-member" }] as never;

const notification = {
  id: "notification-id",
  memberId: "member-id",
  subject: "Test notification",
  body: "Notification body",
  isRead: false,
  isArchived: false,
  isSnoozed: false,
  snoozedUntil: null,
  deliveredAt: [],
  createdAt: new Date("2026-07-23T12:00:00.000Z"),
  updatedAt: new Date("2026-07-23T12:00:00.000Z"),
  readAt: null,
  firstSeenAt: null,
  archivedAt: null,
  avatar: null,
  primaryActionLabel: null,
  primaryActionUrl: null,
  secondaryActionLabel: null,
  secondaryActionUrl: null,
  tags: ["messages"],
  deleteKeys: [],
  readKeys: [],
  data: {},
  redirectUrl: "/people/sender-id",
  notificationType: "new-direct-message",
};

afterEach(() => {
  sentryMock.captureException.mockClear();
  webPushMock.sendNewNotificationPushes.mockClear();
});

const notificationContent = {
  notificationType: "test-notification",
  subject: "Test notification",
  body: "Notification body",
  data: {},
  deleteKeys: [],
  readKeys: [],
  tags: ["test"],
};

const makeCreateNotificationsLayer = () => {
  const createManyAndReturn = vi.fn(({ data }: { data: Record<string, unknown>[] }) =>
    Effect.succeed(
      data.map((row, index) => ({
        ...notification,
        ...row,
        id: `notification-${index}`,
      })),
    ),
  );
  const publish = vi.fn();
  const prismaLayer = Layer.succeed(PrismaService, {
    member: {
      findMany: () =>
        Effect.succeed([
          { id: "alerted-member", organizationId: "organization-id" },
          { id: "muted-member", organizationId: "organization-id" },
        ]),
    },
    notification: { createManyAndReturn },
    $transaction: <A, E, R>(effect: Effect.Effect<A, E, R>) => effect,
  } as never);
  const redisLayer = Layer.succeed(RedisClientService, {
    getConnection: {
      pipeline: () => ({ exec: () => Promise.resolve([]), publish }),
    },
  } as never);

  return {
    createManyAndReturn,
    layer: Layer.mergeAll(AnalyticsTestLayer, prismaLayer, redisLayer, WebPushTestLayer),
    publish,
  };
};

describe("createNotifications", () => {
  it.effect("deduplicates repeated logical notifications with stable per-recipient IDs", () => {
    const { createManyAndReturn, layer, publish } = makeCreateNotificationsLayer();

    return Effect.gen(function* () {
      const content = { ...notificationContent, deduplicationKey: "poll-closed:poll-1:1" };
      yield* createNotifications(["alerted-member", "muted-member"], content, {
        deferDelivery: true,
      });
      yield* createNotifications(["alerted-member", "muted-member"], content, {
        deferDelivery: true,
      });

      const first = createManyAndReturn.mock.calls[0]?.[0];
      const second = createManyAndReturn.mock.calls[1]?.[0];
      expect(first).toEqual(second);
      expect(first).toMatchObject({ skipDuplicates: true });
      expect(first?.data[0]?.id).not.toEqual(first?.data[1]?.id);
      expect(publish).not.toHaveBeenCalled();
    }).pipe(Effect.provide(layer));
  });

  it.effect("persists every recipient while alerting only the eligible subset", () => {
    const { createManyAndReturn, layer, publish } = makeCreateNotificationsLayer();

    return Effect.gen(function* () {
      yield* createNotifications(["alerted-member", "muted-member"], notificationContent, {
        alertMemberIds: ["alerted-member"],
        activitySignals: NEEDS_BOTH,
      });

      expect(createManyAndReturn).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({ memberId: "alerted-member" }),
          expect.objectContaining({ memberId: "muted-member" }),
        ],
      });
      expect(publish).toHaveBeenCalledOnce();
      expect(publish).toHaveBeenCalledWith(
        "reintersect::notifications::{alerted-member}",
        expect.any(String),
      );
      expect(webPushMock.sendNewNotificationPushes).toHaveBeenCalledWith([
        expect.objectContaining({ memberId: "alerted-member" }),
      ]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("alerts every persisted recipient when no filter is supplied", () => {
    const { layer, publish } = makeCreateNotificationsLayer();

    return Effect.gen(function* () {
      yield* createNotifications(["alerted-member", "muted-member"], notificationContent, {
        activitySignals: NEEDS_BOTH,
      });

      expect(publish).toHaveBeenCalledTimes(2);
      expect(webPushMock.sendNewNotificationPushes).toHaveBeenCalledWith([
        expect.objectContaining({ memberId: "alerted-member" }),
        expect.objectContaining({ memberId: "muted-member" }),
      ]);
    }).pipe(Effect.provide(layer));
  });
});

describe("publishNotifications", () => {
  it.effect("reports Redis delivery errors without failing notification creation", () => {
    const pipeline = {
      exec: () => Promise.reject(new Error("Redis unavailable")),
      publish: vi.fn(),
    };
    const redisLayer = Layer.succeed(RedisClientService, {
      getConnection: { pipeline: () => pipeline },
    } as never);

    return Effect.gen(function* () {
      yield* publishNotifications([{ ...notification, organizationId: "organization-id" }]);

      expect(pipeline.publish).toHaveBeenCalledOnce();
      expect(pipeline.publish).toHaveBeenCalledWith(
        "reintersect::notifications::{member-id}",
        expect.stringContaining("organization-id"),
      );
      expect(sentryMock.captureException).toHaveBeenCalledOnce();
    }).pipe(Effect.provide(redisLayer));
  });
});

describe("publishNotifications trace context", () => {
  const publishingLayer = (publish: ReturnType<typeof vi.fn>) =>
    Layer.succeed(RedisClientService, {
      getConnection: { pipeline: () => ({ exec: () => Promise.resolve([]), publish }) },
    } as never);

  it.effect("stamps the publishing span so the subscriber can link back to it", () => {
    const publish = vi.fn();

    return Effect.gen(function* () {
      yield* publishNotifications([{ ...notification, organizationId: "organization-id" }]);

      const [, payload] = publish.mock.calls[0] as [string, string];
      const { traceContext } = parse<{ traceContext: Record<string, unknown> }>(payload);
      const span = yield* Effect.currentSpan;

      expect(traceContext).toEqual({
        sampled: span.sampled,
        spanId: expect.stringMatching(/^[0-9a-f]{16}$/u),
        traceId: span.traceId,
      });
    }).pipe(
      Effect.withSpan("notifications.publishNotifications.test"),
      Effect.provide(publishingLayer(publish)),
    );
  });

  it.effect("publishes nothing extra when tracing is disabled", () => {
    const publish = vi.fn();

    return Effect.gen(function* () {
      yield* publishNotifications([{ ...notification, organizationId: "organization-id" }]);

      const [, payload] = publish.mock.calls[0] as [string, string];

      expect(parse<Record<string, unknown>>(payload)).not.toHaveProperty("traceContext");
    }).pipe(Effect.withTracerEnabled(false), Effect.provide(publishingLayer(publish)));
  });
});
