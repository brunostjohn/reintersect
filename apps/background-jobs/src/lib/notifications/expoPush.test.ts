import { createHash } from "node:crypto";
import { describe, expect, it } from "@effect/vitest";
import { type PrismaClient, PrismaClientService, PrismaService } from "@reintersect/database";
import { Expo, RedisClientService } from "@reintersect/effect/services";
import { AnalyticsTestLayer, ExpoTest, ExpoTestLayer, PosthogTest } from "@reintersect/effect/test";
import { backendUrl } from "@reintersect/effect/utils";
import { Clock, Effect, Layer, Ref } from "effect";
import { vi } from "vitest";
import {
  activeSessionHashes,
  buildPushMessages,
  facehashAvatarUrl,
  PUSH_BODY_MAX_LENGTH,
  type PushableNotification,
  pruneStalePushTokens,
  STALE_PUSH_TOKEN_MAX_AGE_MS,
  sendExpoNotificationPushes,
  toPushSnippet,
} from "#lib/notifications/expoPush";
import { PushReceiptsQueue } from "#services/pushReceiptsQueue";

describe("activeSessionHashes", () => {
  it("keeps only valid, unexpired Better Auth sessions", () => {
    const now = 1000;
    const sessions = JSON.stringify([
      { token: "active-session", expiresAt: now + 1 },
      { token: "expired-session", expiresAt: now },
    ]);

    expect(activeSessionHashes(sessions, now)).toEqual([
      {
        token: "active-session",
        hash: createHash("sha256").update("active-session").digest("hex"),
      },
    ]);
    expect(activeSessionHashes("not JSON", now)).toEqual([]);
    expect(activeSessionHashes(null, now)).toEqual([]);
  });
});

describe("Expo provider acceptance analytics", () => {
  const sessionToken = "active-session";
  const prisma = Layer.succeed(PrismaService, {
    member: {
      findMany: () =>
        Effect.succeed([
          {
            id: "member-1",
            userId: "user-1",
            user: {
              pushTokens: [
                {
                  expoPushToken: "ExponentPushToken[a]",
                  sessionTokenHash: createHash("sha256").update(sessionToken).digest("hex"),
                },
                {
                  expoPushToken: "ExponentPushToken[b]",
                  sessionTokenHash: createHash("sha256").update(sessionToken).digest("hex"),
                },
              ],
            },
          },
        ]),
    },
  } as never);
  const redis = Layer.succeed(RedisClientService, {
    get: (key: string) => {
      if (key === "reintersect::bauth::active-sessions-user-1") {
        return Effect.succeed(
          JSON.stringify([{ token: sessionToken, expiresAt: Date.now() + 60_000 }]),
        );
      }
      return Effect.succeed(key === `reintersect::bauth::${sessionToken}` ? "active" : null);
    },
  } as never);
  const queue = Layer.succeed(PushReceiptsQueue, { schedule: () => Effect.void } as never);
  const services = Layer.mergeAll(AnalyticsTestLayer, ExpoTestLayer, prisma, redis, queue);

  it.effect(
    "captures one event per accepted notification, not per device, through the send path",
    () =>
      Effect.gen(function* () {
        const posthog = yield* PosthogTest;
        const expo = yield* ExpoTest;

        const notifications = [notification(), notification({ id: "notification-2" })];
        yield* expo.setNextTickets([
          { status: "ok", id: "receipt-1" },
          { status: "ok", id: "receipt-2" },
          { status: "ok", id: "receipt-3" },
          { status: "error", message: "rejected" },
        ]);
        yield* Effect.sync(() => vi.stubEnv("VITEST", ""));
        yield* sendExpoNotificationPushes(notifications, {
          badge: 0,
          suppressedMemberIds: new Set(),
        });

        const events = yield* posthog.getCapturedEvents;
        expect(events).toHaveLength(2);
        expect(events.map(({ properties }) => properties?.notification_id)).toEqual([
          "notification-1",
          "notification-2",
        ]);
        expect(events[0]).toMatchObject({
          distinctId: "user-1",
          event: "notification_sent",
          properties: {
            notification_id: "notification-1",
            notification_type: "new-direct-message",
            channel: "expo_push",
            ephemeral: false,
            $insert_id: "notification_sent:notification-1:expo_push",
          },
        });

        yield* expo.setNextTickets([
          { status: "error", message: "rejected" },
          { status: "error", message: "rejected" },
        ]);
        yield* sendExpoNotificationPushes([notification({ id: "notification-3" })], {
          badge: 0,
          suppressedMemberIds: new Set(),
        });
        expect(yield* posthog.getCapturedEvents).toHaveLength(2);
      }).pipe(Effect.ensuring(Effect.sync(() => vi.unstubAllEnvs())), Effect.provide(services)),
  );

  it.effect("keeps provider acceptance independent of analytics delivery", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      const expo = yield* ExpoTest;

      yield* posthog.failCaptures;
      yield* expo.setNextTickets([{ status: "ok", id: "receipt-1" }]);
      yield* Effect.sync(() => vi.stubEnv("VITEST", ""));
      yield* sendExpoNotificationPushes([notification({ data: { ephemeral: true } })], {
        badge: 0,
        suppressedMemberIds: new Set(),
      });
      expect(yield* posthog.getCapturedEvents).toHaveLength(0);
      expect(yield* expo.getSentPushNotifications).toHaveLength(2);
    }).pipe(Effect.ensuring(Effect.sync(() => vi.unstubAllEnvs())), Effect.provide(services)),
  );
});

const notification = (overrides: Partial<PushableNotification> = {}): PushableNotification => ({
  avatar: null,
  body: "Reply body",
  data: {},
  id: "notification-1",
  memberId: "member-1",
  notificationType: "new-direct-message",
  organizationId: "organization-1",
  redirectUrl: "https://app.reintersect.com/circles/general/conversation/post-1",
  subject: "Fabia replied to your conversation.",
  ...overrides,
});

describe("buildPushMessages", () => {
  it("derives title/body/data from the notification row, one message per token", () => {
    const messages = buildPushMessages(
      [notification()],
      new Map([["member-1", ["ExponentPushToken[aaa]", "ExponentPushToken[bbb]"]]]),
    );

    expect(messages).toEqual([
      {
        body: "Reply body",
        data: {
          notificationId: "notification-1",
          organizationId: "organization-1",
          redirectUrl: "https://app.reintersect.com/circles/general/conversation/post-1",
        },
        sound: "default",
        title: "Fabia replied to your conversation.",
        to: "ExponentPushToken[aaa]",
      },
      {
        body: "Reply body",
        data: {
          notificationId: "notification-1",
          organizationId: "organization-1",
          redirectUrl: "https://app.reintersect.com/circles/general/conversation/post-1",
        },
        sound: "default",
        title: "Fabia replied to your conversation.",
        to: "ExponentPushToken[bbb]",
      },
    ]);
  });

  it("skips members without registered tokens", () => {
    const messages = buildPushMessages(
      [notification(), notification({ id: "notification-2", memberId: "member-2" })],
      new Map([["member-2", ["ExponentPushToken[ccc]"]]]),
    );

    expect(messages).toHaveLength(1);
    expect(messages[0]?.to).toBe("ExponentPushToken[ccc]");
    expect(messages[0]?.data?.notificationId).toBe("notification-2");
  });

  it("keeps each notification's workspace on a user-scoped device token", () => {
    const token = "ExponentPushToken[shared-device]";
    const messages = buildPushMessages(
      [
        notification({ organizationId: "organization-1" }),
        notification({
          id: "notification-2",
          memberId: "member-2",
          organizationId: "organization-2",
        }),
      ],
      new Map([
        ["member-1", [token]],
        ["member-2", [token]],
      ]),
    );

    expect(messages.map(({ data }) => data?.organizationId)).toEqual([
      "organization-1",
      "organization-2",
    ]);
  });

  it("adds richContent + mutableContent for the iOS NSE when an avatar exists", () => {
    const [withAvatar] = buildPushMessages(
      [notification({ avatar: "https://cdn.example.com/avatar.png" })],
      new Map([["member-1", ["ExponentPushToken[aaa]"]]]),
    );

    expect(withAvatar?.mutableContent).toBe(true);
    expect(withAvatar?.richContent).toEqual({ image: "https://cdn.example.com/avatar.png" });

    const [withoutAvatar] = buildPushMessages(
      [notification()],
      new Map([["member-1", ["ExponentPushToken[aaa]"]]]),
    );

    expect(withoutAvatar?.mutableContent).toBeUndefined();
    expect(withoutAvatar?.richContent).toBeUndefined();
  });

  it("falls back to the actor's facehash avatar when the notification has none", () => {
    const actor = { firstName: "Fabia", id: "member-actor", lastName: "Keller" };
    const [message] = buildPushMessages(
      [notification({ actor })],
      new Map([["member-1", ["ExponentPushToken[aaa]"]]]),
    );

    expect(message?.mutableContent).toBe(true);
    expect(message?.richContent).toEqual({
      image: `${backendUrl}/facehash/member-actor.png?initials=FK`,
    });
  });

  it("prefers the uploaded avatar over the facehash fallback", () => {
    const [message] = buildPushMessages(
      [
        notification({
          actor: { firstName: "Fabia", id: "member-actor", lastName: "Keller" },
          avatar: "https://cdn.example.com/avatar.png",
        }),
      ],
      new Map([["member-1", ["ExponentPushToken[aaa]"]]]),
    );

    expect(message?.richContent).toEqual({ image: "https://cdn.example.com/avatar.png" });
  });

  it("sends no image only when avatar and actor are both missing", () => {
    const [message] = buildPushMessages(
      [notification()],
      new Map([["member-1", ["ExponentPushToken[aaa]"]]]),
    );

    expect(message?.mutableContent).toBeUndefined();
    expect(message?.richContent).toBeUndefined();
  });

  it("omits redirectUrl from data when the notification has none", () => {
    const [message] = buildPushMessages(
      [notification({ redirectUrl: null, subject: null })],
      new Map([["member-1", ["ExponentPushToken[aaa]"]]]),
    );

    expect(message?.data).toEqual({
      notificationId: "notification-1",
      organizationId: "organization-1",
    });
    expect(message?.title).toBeUndefined();
  });

  it("bounds title and body to push snippets so no notification kind can overflow", () => {
    const [message] = buildPushMessages(
      [
        notification({
          body: `Fabia: ${"a".repeat(500)}`,
          subject: `Fabia\n\n  replied ${"s".repeat(500)}`,
        }),
      ],
      new Map([["member-1", ["ExponentPushToken[aaa]"]]]),
    );

    expect(message?.body?.length).toBeLessThanOrEqual(PUSH_BODY_MAX_LENGTH);
    expect(message?.body?.startsWith("Fabia: aaa")).toBe(true);
    expect(message?.body?.endsWith("…")).toBe(true);

    expect(message?.title?.length).toBeLessThanOrEqual(PUSH_BODY_MAX_LENGTH);
    expect(message?.title?.startsWith("Fabia replied")).toBe(true);
    expect(message?.title?.endsWith("…")).toBe(true);
  });

  it("stamps each message with the recipient's badge count when a badge map is given", () => {
    const messages = buildPushMessages(
      [notification(), notification({ id: "notification-2", memberId: "member-2" })],
      new Map([
        ["member-1", ["ExponentPushToken[aaa]"]],
        ["member-2", ["ExponentPushToken[bbb]"]],
      ]),
      new Map([
        ["member-1", 5],
        ["member-2", 0],
      ]),
    );

    expect(messages.map(({ badge }) => badge)).toEqual([5, 0]);
  });

  it("omits the badge for members missing from the badge map and when no map is given", () => {
    const tokens = new Map([["member-1", ["ExponentPushToken[aaa]"]]]);

    const [withEmptyMap] = buildPushMessages([notification()], tokens, new Map());
    expect(withEmptyMap?.badge).toBeUndefined();
    expect(withEmptyMap && "badge" in withEmptyMap).toBe(false);

    const [withoutMap] = buildPushMessages([notification()], tokens);
    expect(withoutMap?.badge).toBeUndefined();
  });
});

describe("facehashAvatarUrl", () => {
  it("builds the backend facehash URL with both initials", () => {
    expect(facehashAvatarUrl({ firstName: "Fabia", id: "member-1", lastName: "Keller" })).toBe(
      `${backendUrl}/facehash/member-1.png?initials=FK`,
    );
  });

  it("uses a single initial when only one name part is known", () => {
    expect(facehashAvatarUrl({ firstName: "Fabia", id: "member-1" })).toBe(
      `${backendUrl}/facehash/member-1.png?initials=F`,
    );
    expect(facehashAvatarUrl({ firstName: null, id: "member-1", lastName: "Keller" })).toBe(
      `${backendUrl}/facehash/member-1.png?initials=K`,
    );
  });

  it("omits the initials param when no names are known", () => {
    expect(facehashAvatarUrl({ id: "member-1" })).toBe(`${backendUrl}/facehash/member-1.png`);
    expect(facehashAvatarUrl({ firstName: "  ", id: "member-1", lastName: null })).toBe(
      `${backendUrl}/facehash/member-1.png`,
    );
  });

  it("URL-encodes the id and initials", () => {
    expect(facehashAvatarUrl({ firstName: "Łukasz", id: "member/1", lastName: "Nowak" })).toBe(
      `${backendUrl}/facehash/member%2F1.png?initials=%C5%81N`,
    );
  });
});

describe("toPushSnippet", () => {
  it("collapses whitespace and leaves short text alone", () => {
    expect(toPushSnippet("hello\n\n  world ")).toBe("hello world");
  });

  it("truncates long text with an ellipsis within the length budget", () => {
    const snippet = toPushSnippet("a".repeat(500));

    expect(snippet.length).toBeLessThanOrEqual(PUSH_BODY_MAX_LENGTH);
    expect(snippet.endsWith("…")).toBe(true);
  });
});

describe("pruneStalePushTokens", () => {
  interface DeleteManyArgs {
    where: { lastRegisteredAt: { lt: Date } };
  }

  it.effect(
    "deletes tokens whose lastRegisteredAt is older than the staleness window",
    Effect.fn(function* () {
      const calls: DeleteManyArgs[] = [];
      const prismaLayer = PrismaService.Default.pipe(
        Layer.provide(
          Layer.succeed(PrismaClientService, {
            userPushToken: {
              deleteMany: (args: DeleteManyArgs) => {
                calls.push(args);
                return Promise.resolve({ count: 2 });
              },
            },
          } as unknown as PrismaClient),
        ),
      );

      const now = yield* Clock.currentTimeMillis;
      yield* pruneStalePushTokens.pipe(Effect.provide(prismaLayer));

      expect(calls).toHaveLength(1);
      expect(calls[0]?.where.lastRegisteredAt.lt.getTime()).toBe(now - STALE_PUSH_TOKEN_MAX_AGE_MS);
    }),
  );
});

describe("push delivery + token pruning (ExpoTest fixture)", () => {
  it.effect(
    "sends built messages and reports DeviceNotRegistered tokens for pruning",
    Effect.fn(function* () {
      const expo = yield* Expo;
      const expoTest = yield* ExpoTest;
      const pruned = yield* Ref.make<readonly string[]>([]);

      const messages = buildPushMessages(
        [notification(), notification({ id: "notification-2", memberId: "member-2" })],
        new Map([
          ["member-1", ["ExponentPushToken[alive]"]],
          ["member-2", ["ExponentPushToken[dead]"]],
        ]),
      );

      yield* expoTest.setNextTickets([
        { id: "receipt-1", status: "ok" },
        {
          details: { error: "DeviceNotRegistered", expoPushToken: "ExponentPushToken[dead]" },
          message: "device gone",
          status: "error",
        },
      ]);

      const result = yield* expo.sendPushNotifications(messages, {
        onDeviceNotRegistered: (tokens) => Ref.set(pruned, tokens),
      });

      expect(yield* Ref.get(pruned)).toEqual(["ExponentPushToken[dead]"]);
      expect(result.pendingReceipts).toEqual([
        { expoPushToken: "ExponentPushToken[alive]", receiptId: "receipt-1" },
      ]);

      const sent = yield* expoTest.getSentPushNotifications;
      expect(sent).toHaveLength(2);
    }, Effect.provide(ExpoTestLayer)),
  );
});
