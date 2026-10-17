import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  memberFocusedRedisKey,
  NotificationKeys,
  REALTIME_ACTIVITY_FOCUS_TTL,
  WebPushPayloadSchema,
} from "@reintersect/effect/schema";
import { RedisClientService } from "@reintersect/effect/services/redis";
import {
  AnalyticsTestLayer,
  PosthogTest,
  RedisTestLayer,
  runRedisCommand,
  WebPushTest,
  WebPushTestLayer,
} from "@reintersect/effect/test";
import { Array, Clock, Duration, Effect, Layer, Order, pipe, Schema } from "effect";
import { parse } from "superjson";
import { afterEach, vi } from "vitest";
import {
  deleteMemberNotificationsByDeleteKey,
  deleteNotificationsByDeleteKeyForAllMembers,
} from "#lib/notifications/cleanup";
import {
  queuePushNotificationDismissals,
  takePendingPushNotificationDismissals,
} from "#lib/notifications/pushDismissals";
import { sendNewNotificationPushes } from "#lib/notifications/webPush";

const sentryMock = vi.hoisted(() => ({ captureException: vi.fn() }));

vi.mock("@sentry/bun", () => sentryMock);

const makeSubscription = (id: string) => ({
  id,
  endpoint: `https://push.example.com/${id}`,
  keysAuth: `auth-${id}`,
  keysP256dh: `p256dh-${id}`,
});

const addFocusedPresence = Effect.fn("test.addFocusedPresence")(function* (
  memberId: string,
  score: number,
) {
  const redis = yield* RedisClientService;

  yield* Effect.promise(
    async () =>
      await redis.getConnection.zadd(
        memberFocusedRedisKey(memberId),
        score,
        `${memberId}:connection-1`,
      ),
  );
});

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
const delivery = { ...notification, organizationId: "organization-id" };

afterEach(() => {
  sentryMock.captureException.mockClear();
});

describe("web push delivery", () => {
  it.effect("fans out one visible payload and prunes only 404/410 subscriptions", () => {
    const subscriptions = [
      makeSubscription("success"),
      makeSubscription("gone"),
      makeSubscription("transient"),
    ];
    const deleteMany = vi.fn(() => Effect.succeed({ count: 1 }));
    const prismaLayer = Layer.succeed(PrismaService, {
      $executeRaw: () => Effect.succeed(1),
      notification: {
        findUnique: () => Effect.succeed({ deliveredAt: [new Date("2026-09-04T10:00:00Z")] }),
      },
      member: {
        findMany: () =>
          Effect.succeed([
            {
              id: notification.memberId,
              user: { id: "user-id", userWebPushSubscriptions: subscriptions },
            },
          ]),
      },
      userWebPushSubscription: {
        deleteMany,
      },
    } as never);

    return Effect.gen(function* () {
      const webPush = yield* WebPushTest;
      const posthog = yield* PosthogTest;

      yield* webPush.failEndpoint(subscriptions[1].endpoint, 410);
      yield* webPush.failEndpoint(subscriptions[2].endpoint, 500);
      yield* queuePushNotificationDismissals("user-id", [
        "dismissed-notification-1",
        "dismissed-notification-2",
      ]);
      yield* sendNewNotificationPushes([delivery]);

      const sent = yield* webPush.getSentNotifications;
      const payloads = sent.map(({ payload }) =>
        Schema.decodeUnknownSync(WebPushPayloadSchema)(parse(String(payload))),
      );

      expect(yield* posthog.getCapturedEvents).toMatchObject([
        {
          event: "notification_sent",
          distinctId: "user-id",
          properties: {
            notification_id: delivery.id,
            channel: "web_push",
            $insert_id: `notification_sent:${delivery.id}:web_push`,
          },
        },
      ]);
      expect(sent).toHaveLength(3);
      expect(sent.map(({ subscription }) => subscription.endpoint)).toEqual(
        subscriptions.map(({ endpoint }) => endpoint),
      );
      expect(new Set(sent.map(({ payload }) => payload)).size).toBe(1);
      expect(deleteMany).toHaveBeenCalledOnce();
      expect(deleteMany).toHaveBeenCalledWith({ where: { id: "gone" } });
      expect(sentryMock.captureException).toHaveBeenCalledOnce();
      expect(
        payloads.map(({ dismissedNotificationIds }) =>
          pipe(dismissedNotificationIds ?? [], Array.sort(Order.string)),
        ),
      ).toEqual([
        ["dismissed-notification-1", "dismissed-notification-2"],
        ["dismissed-notification-1", "dismissed-notification-2"],
        ["dismissed-notification-1", "dismissed-notification-2"],
      ]);
    }).pipe(
      Effect.provide(
        Layer.mergeAll(AnalyticsTestLayer, prismaLayer, RedisTestLayer, WebPushTestLayer),
      ),
    );
  });

  it.effect("does not consume pending dismissals when the user has no subscriptions", () => {
    const prismaLayer = Layer.succeed(PrismaService, {
      member: {
        findMany: () =>
          Effect.succeed([
            {
              id: notification.memberId,
              user: { id: "user-id", userWebPushSubscriptions: [] },
            },
          ]),
      },
    } as never);

    return Effect.gen(function* () {
      yield* queuePushNotificationDismissals("user-id", ["dismissed-notification"]);
      yield* sendNewNotificationPushes([delivery]);

      expect(
        yield* runRedisCommand((redis) =>
          redis.smembers("reintersect::push-notification-dismissals::{user-id}"),
        ),
      ).toStrictEqual(["dismissed-notification"]);
    }).pipe(
      Effect.provide(
        Layer.mergeAll(AnalyticsTestLayer, prismaLayer, RedisTestLayer, WebPushTestLayer),
      ),
    );
  });

  it.effect("reports an envelope whose metadata cannot fit without failing delivery", () => {
    const subscription = makeSubscription("subscription");
    const prismaLayer = Layer.succeed(PrismaService, {
      member: {
        findMany: () =>
          Effect.succeed([
            {
              id: notification.memberId,
              user: { id: "user-id", userWebPushSubscriptions: [subscription] },
            },
          ]),
      },
      userWebPushSubscription: {
        deleteMany: () => Effect.succeed({ count: 0 }),
      },
    } as never);

    return Effect.gen(function* () {
      const webPush = yield* WebPushTest;

      yield* sendNewNotificationPushes([
        {
          ...delivery,
          body: "",
          data: { value: "x".repeat(5000) },
        },
      ]);

      expect(yield* webPush.getSentNotifications).toStrictEqual([]);
      expect(sentryMock.captureException).toHaveBeenCalledOnce();
    }).pipe(
      Effect.provide(
        Layer.mergeAll(AnalyticsTestLayer, prismaLayer, RedisTestLayer, WebPushTestLayer),
      ),
    );
  });

  it.effect("skips a focused member without consuming pending dismissals", () => {
    const prismaLayer = Layer.succeed(PrismaService, {
      member: {
        findMany: () =>
          Effect.succeed([
            {
              id: notification.memberId,
              user: {
                id: "user-id",
                userWebPushSubscriptions: [makeSubscription("subscription")],
              },
            },
          ]),
      },
    } as never);

    return Effect.gen(function* () {
      const now = yield* Clock.currentTimeMillis;
      const webPush = yield* WebPushTest;

      yield* addFocusedPresence(notification.memberId, now);
      yield* queuePushNotificationDismissals("user-id", ["dismissed-notification"]);
      yield* sendNewNotificationPushes([delivery]);

      expect(yield* webPush.getSentNotifications).toStrictEqual([]);
      expect(
        yield* runRedisCommand((redis) =>
          redis.smembers("reintersect::push-notification-dismissals::{user-id}"),
        ),
      ).toStrictEqual(["dismissed-notification"]);
    }).pipe(
      Effect.provide(
        Layer.mergeAll(AnalyticsTestLayer, prismaLayer, RedisTestLayer, WebPushTestLayer),
      ),
    );
  });

  it.effect("gates focused presence per member rather than per user", () => {
    const otherNotification = {
      ...notification,
      id: "other-notification-id",
      memberId: "other-member-id",
    };
    const subscription = makeSubscription("subscription");
    const prismaLayer = Layer.succeed(PrismaService, {
      member: {
        findMany: () =>
          Effect.succeed([
            {
              id: notification.memberId,
              user: { id: "user-id", userWebPushSubscriptions: [subscription] },
            },
            {
              id: otherNotification.memberId,
              user: { id: "user-id", userWebPushSubscriptions: [subscription] },
            },
          ]),
      },
      userWebPushSubscription: {
        deleteMany: () => Effect.succeed({ count: 0 }),
      },
    } as never);

    return Effect.gen(function* () {
      const now = yield* Clock.currentTimeMillis;
      const webPush = yield* WebPushTest;

      yield* addFocusedPresence(notification.memberId, now);
      yield* sendNewNotificationPushes([
        delivery,
        { ...otherNotification, organizationId: "other-organization-id" },
      ]);

      const sent = yield* webPush.getSentNotifications;
      expect(sent).toHaveLength(1);
      const payload = yield* Schema.decodeUnknown(WebPushPayloadSchema)(
        parse(String(sent[0]?.payload)),
      );
      expect(payload.data.id).toBe(otherNotification.id);
      expect(payload.data.organizationId).toBe("other-organization-id");
    }).pipe(
      Effect.provide(
        Layer.mergeAll(AnalyticsTestLayer, prismaLayer, RedisTestLayer, WebPushTestLayer),
      ),
    );
  });

  it.effect("prunes stale focused presence and sends the notification", () => {
    const subscription = makeSubscription("subscription");
    const prismaLayer = Layer.succeed(PrismaService, {
      member: {
        findMany: () =>
          Effect.succeed([
            {
              id: notification.memberId,
              user: { id: "user-id", userWebPushSubscriptions: [subscription] },
            },
          ]),
      },
      userWebPushSubscription: {
        deleteMany: () => Effect.succeed({ count: 0 }),
      },
    } as never);

    return Effect.gen(function* () {
      const now = yield* Clock.currentTimeMillis;
      const webPush = yield* WebPushTest;

      const staleScore = now - Duration.toMillis(REALTIME_ACTIVITY_FOCUS_TTL) - 1;

      yield* addFocusedPresence(notification.memberId, staleScore);
      yield* sendNewNotificationPushes([delivery]);

      expect(yield* webPush.getSentNotifications).toHaveLength(1);
      expect(
        yield* runRedisCommand((redis) =>
          redis.zcard(memberFocusedRedisKey(notification.memberId)),
        ),
      ).toBe(0);
    }).pipe(
      Effect.provide(
        Layer.mergeAll(AnalyticsTestLayer, prismaLayer, RedisTestLayer, WebPushTestLayer),
      ),
    );
  });

  it.effect("sends plain text without the rich text twin to the push endpoint", () => {
    const subscription = makeSubscription("subscription");
    const prismaLayer = Layer.succeed(PrismaService, {
      member: {
        findMany: () =>
          Effect.succeed([
            {
              id: notification.memberId,
              user: { id: "user-id", userWebPushSubscriptions: [subscription] },
            },
          ]),
      },
      userWebPushSubscription: {
        deleteMany: () => Effect.succeed({ count: 0 }),
      },
    } as never);
    const richText = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Notification body" }] }],
    };

    return Effect.gen(function* () {
      const webPush = yield* WebPushTest;

      yield* sendNewNotificationPushes([
        { ...delivery, richSubject: richText, richBody: richText },
      ]);

      const sent = yield* webPush.getSentNotifications;
      const parsed = parse<{ data: Record<string, unknown> }>(String(sent[0]?.payload));

      expect(sent).toHaveLength(1);
      expect(parsed.data).not.toHaveProperty("richSubject");
      expect(parsed.data).not.toHaveProperty("richBody");
      expect(parsed.data).toMatchObject({ body: delivery.body, subject: delivery.subject });
    }).pipe(
      Effect.provide(
        Layer.mergeAll(AnalyticsTestLayer, prismaLayer, RedisTestLayer, WebPushTestLayer),
      ),
    );
  });

  it.effect("fails open to push when focused-presence Redis is unavailable", () => {
    const subscription = makeSubscription("subscription");
    const prismaLayer = Layer.succeed(PrismaService, {
      member: {
        findMany: () =>
          Effect.succeed([
            {
              id: notification.memberId,
              user: { id: "user-id", userWebPushSubscriptions: [subscription] },
            },
          ]),
      },
      userWebPushSubscription: {
        deleteMany: () => Effect.succeed({ count: 0 }),
      },
    } as never);
    const redisLayer = Layer.succeed(RedisClientService, {
      getConnection: {
        spop: () => Promise.resolve([]),
        zremrangebyscore: () => Promise.reject(new Error("Redis unavailable")),
      },
    } as never);

    return Effect.gen(function* () {
      const webPush = yield* WebPushTest;

      yield* sendNewNotificationPushes([delivery]);

      expect(yield* webPush.getSentNotifications).toHaveLength(1);
    }).pipe(
      Effect.provide(Layer.mergeAll(AnalyticsTestLayer, prismaLayer, redisLayer, WebPushTestLayer)),
    );
  });

  it.effect("still sends the visible notification when dismissal collection fails", () => {
    const subscription = makeSubscription("success");
    const prismaLayer = Layer.succeed(PrismaService, {
      member: {
        findMany: () =>
          Effect.succeed([
            {
              id: notification.memberId,
              user: { id: "user-id", userWebPushSubscriptions: [subscription] },
            },
          ]),
      },
      userWebPushSubscription: {
        deleteMany: () => Effect.succeed({ count: 0 }),
      },
    } as never);
    const redisLayer = Layer.succeed(RedisClientService, {
      getConnection: {
        spop: () => Promise.reject(new Error("Redis unavailable")),
        zremrangebyscore: () => Promise.resolve(0),
        zrange: () => Promise.resolve([]),
      },
    } as never);

    return Effect.gen(function* () {
      const webPush = yield* WebPushTest;

      yield* sendNewNotificationPushes([delivery]);

      const sent = yield* webPush.getSentNotifications;
      expect(sent).toHaveLength(1);
      const payload = yield* Schema.decodeUnknown(WebPushPayloadSchema)(
        parse(String(sent[0]?.payload)),
      );
      expect(payload).toEqual(expect.objectContaining({ type: "newNotification" }));
    }).pipe(
      Effect.provide(Layer.mergeAll(AnalyticsTestLayer, prismaLayer, redisLayer, WebPushTestLayer)),
    );
  });

  it.effect("queues exact deleted notification ids for each affected user", () => {
    const deleteKey = NotificationKeys.post("post-id");
    const deleteMany = vi.fn(() => Effect.succeed({ count: 3 }));
    const prismaLayer = Layer.succeed(PrismaService, {
      notification: {
        findMany: () =>
          Effect.succeed([
            { id: "notification-1", member: { userId: "user-1" } },
            { id: "notification-2", member: { userId: "user-1" } },
            { id: "notification-3", member: { userId: "user-2" } },
          ]),
        deleteMany,
      },
    } as never);

    return Effect.gen(function* () {
      expect(yield* deleteNotificationsByDeleteKeyForAllMembers(deleteKey)).toEqual([
        "notification-1",
        "notification-2",
        "notification-3",
      ]);

      expect(deleteMany).toHaveBeenCalledWith({
        where: { id: { in: ["notification-1", "notification-2", "notification-3"] } },
      });
      expect(new Set(yield* takePendingPushNotificationDismissals("user-1"))).toStrictEqual(
        new Set(["notification-1", "notification-2"]),
      );
      expect(yield* takePendingPushNotificationDismissals("user-2")).toStrictEqual([
        "notification-3",
      ]);
    }).pipe(Effect.provide(Layer.mergeAll(AnalyticsTestLayer, prismaLayer, RedisTestLayer)));
  });

  it.effect("scopes delete-key cleanup to one member after access loss", () => {
    const deleteKey = NotificationKeys.team("team-id");
    const findMany = vi.fn(() =>
      Effect.succeed([{ id: "notification-1", member: { userId: "user-1" } }]),
    );
    const prismaLayer = Layer.succeed(PrismaService, {
      notification: {
        findMany,
        deleteMany: () => Effect.succeed({ count: 1 }),
      },
    } as never);

    return Effect.gen(function* () {
      const revokedAt = new Date("2026-08-12T00:00:00.000Z");

      expect(
        yield* deleteMemberNotificationsByDeleteKey({
          memberId: "member-id",
          deleteKey,
          createdBefore: revokedAt,
        }),
      ).toEqual(["notification-1"]);

      expect(findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            memberId: "member-id",
            createdAt: { lte: revokedAt },
            deleteKeys: { hasSome: [deleteKey] },
          },
        }),
      );
    }).pipe(Effect.provide(Layer.mergeAll(AnalyticsTestLayer, prismaLayer, RedisTestLayer)));
  });
});

it.effect("captures one accepted channel event across multiple successful subscriptions", () => {
  const prisma = Layer.succeed(PrismaService, {
    member: {
      findMany: () =>
        Effect.succeed([
          {
            id: delivery.memberId,
            user: {
              id: "recipient",
              userWebPushSubscriptions: [makeSubscription("one"), makeSubscription("two")],
            },
          },
        ]),
    },
    $executeRaw: () => Effect.succeed(1),
    notification: {
      findUnique: () => Effect.succeed({ deliveredAt: [new Date("2026-09-04T10:00:00Z")] }),
    },
  } as never);
  return Effect.gen(function* () {
    const posthog = yield* PosthogTest;
    const push = yield* WebPushTest;

    yield* sendNewNotificationPushes([delivery]);
    expect(yield* push.getSentNotifications).toHaveLength(2);
    expect(yield* posthog.getCapturedEvents).toMatchObject([
      { event: "notification_sent", timestamp: new Date("2026-09-04T10:00:00Z") },
    ]);
  }).pipe(
    Effect.provide(Layer.mergeAll(prisma, AnalyticsTestLayer, RedisTestLayer, WebPushTestLayer)),
  );
});

it.effect(
  "captures one ephemeral accepted attempt without a notification row across mixed subscriptions",
  () => {
    const failed = makeSubscription("failed");
    const subscriptions = [makeSubscription("one"), makeSubscription("two"), failed];
    const prisma = Layer.succeed(PrismaService, {
      member: {
        findMany: () =>
          Effect.succeed([
            {
              id: delivery.memberId,
              user: { id: "recipient", userWebPushSubscriptions: subscriptions },
            },
          ]),
      },
    } as never);
    return Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      const push = yield* WebPushTest;

      yield* push.failEndpoint(failed.endpoint, 500);
      yield* sendNewNotificationPushes([{ ...delivery, data: { ephemeral: true } }]);
      expect(yield* push.getSentNotifications).toHaveLength(3);
      const events = yield* posthog.getCapturedEvents;
      expect(events).toMatchObject([
        { event: "notification_sent", timestamp: new Date(0), properties: { ephemeral: true } },
      ]);
      expect(events[0]?.properties).not.toHaveProperty("$insert_id");
    }).pipe(
      Effect.provide(Layer.mergeAll(prisma, AnalyticsTestLayer, RedisTestLayer, WebPushTestLayer)),
    );
  },
);
