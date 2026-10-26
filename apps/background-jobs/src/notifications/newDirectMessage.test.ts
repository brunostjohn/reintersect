import type { RedisClientService, S3Service, WebPush } from "@reintersect/effect/services";
import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  messageViewingRedisKey,
  NotificationDeliverySchema,
  NotificationKeys,
  REALTIME_ACTIVITY_VIEWING_TTL,
  WebPushPayloadSchema,
} from "@reintersect/effect/schema";
import { RedisClientService as RedisClient } from "@reintersect/effect/services/redis";
import {
  AnalyticsTestLayer,
  observeRedisPublications,
  RedisTestLayer,
  runRedisCommand,
  S3TestLayer,
  WebPushTest,
  WebPushTestLayer,
} from "@reintersect/effect/test";
import { appUrl } from "@reintersect/effect/utils";
import { Clock, Duration, Effect, Layer, Schema } from "effect";
import { parse } from "superjson";
import { vi } from "vitest";
import { notificationKey } from "#lib/notifications/util";
import {
  directMessagePushBody,
  NewDirectMessageNotification,
} from "#notifications/newDirectMessage";

vi.mock(
  "#activity/notificationSignals",
  async () => (await import("#testFixtures/activitySignals")).everyRecipientNeedsYou,
);

const SENDER_ID = "sender-1";
const RECIPIENT_ID = "recipient-1";
const MESSAGE_ID = "message-1";

interface RunnableDirectMessageNotification {
  run: (
    payload: { messageId: string },
    context: { actorId?: string },
  ) => Effect.Effect<void, unknown, PrismaService | RedisClientService | S3Service | WebPush>;
}

const notification = NewDirectMessageNotification as unknown as RunnableDirectMessageNotification;

const messageContent = (tail = ""): JSONContent => ({
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [{ type: "text", text: `  Hello    Fabia   ${tail}   ` }],
    },
  ],
});

const mutedConversationQueries: unknown[] = [];

const makePrismaLayer = ({
  content = messageContent(),
  createManyAndReturn = vi.fn(),
  mutedAt,
}: {
  readonly content?: JSONContent;
  readonly createManyAndReturn?: ReturnType<typeof vi.fn>;
  readonly mutedAt?: Date;
} = {}) =>
  Layer.succeed(PrismaService, {
    memberChatConversation: {
      findFirst: (query: unknown) => {
        mutedConversationQueries.push(query);

        return Effect.succeed(mutedAt === undefined ? null : { id: "conversation-muted" });
      },
    },
    memberChatMessage: {
      findFirst: () => Effect.succeed({ toMemberId: RECIPIENT_ID }),
      findFirstOrThrow: () =>
        Effect.succeed({
          content,
          fromMember: {
            id: SENDER_ID,
            user: {
              firstName: "Ada",
              lastName: "Lovelace",
              image: "avatar-key",
              imageTransformedAt: new Date("2026-09-24T12:00:00.000Z"),
            },
          },
        }),
    },
    member: {
      findMany: () =>
        Effect.succeed([
          {
            id: RECIPIENT_ID,
            organizationId: "organization-1",
            user: {
              id: "recipient-user",
              userWebPushSubscriptions: [
                {
                  id: "subscription-1",
                  endpoint: "https://push.example.test/subscription-1",
                  keysAuth: "auth",
                  keysP256dh: "p256dh",
                },
              ],
            },
          },
        ]),
    },
    notification: {
      createManyAndReturn,
    },
  } as never);

const NotificationTestLayer = (prismaLayer: Layer.Layer<PrismaService>) =>
  Layer.mergeAll(AnalyticsTestLayer, prismaLayer, RedisTestLayer, S3TestLayer, WebPushTestLayer);

const addViewingPresence = Effect.fn("test.addViewingPresence")(function* (
  memberId: string,
  score: number,
) {
  const redis = yield* RedisClient;
  yield* Effect.promise(
    async () =>
      await redis.getConnection.zadd(
        messageViewingRedisKey(SENDER_ID, RECIPIENT_ID),
        score,
        `${memberId}:connection-1`,
      ),
  );
});

describe("NewDirectMessageNotification recipients", () => {
  it.effect("drops missing, inactive, and self-addressed messages", () => {
    const findFirst = vi
      .fn()
      .mockReturnValueOnce(Effect.succeed(null))
      .mockReturnValueOnce(Effect.succeed({ toMemberId: SENDER_ID }));
    const prismaLayer = Layer.succeed(PrismaService, {
      memberChatMessage: { findFirst },
    } as never);

    return Effect.gen(function* () {
      const { publications } = yield* observeRedisPublications({
        operation: Effect.gen(function* () {
          yield* notification.run({ messageId: "inactive-message" }, { actorId: SENDER_ID });
          yield* notification.run({ messageId: "self-message" }, { actorId: SENDER_ID });
        }),
      });

      expect(findFirst).toHaveBeenCalledTimes(2);
      expect(publications).toStrictEqual([]);
    }).pipe(Effect.provide(NotificationTestLayer(prismaLayer)));
  });

  it.effect("leaves out a recipient who has the DM open, so they get no item either", () => {
    const prismaLayer = Layer.succeed(PrismaService, {
      memberChatMessage: { findFirst: () => Effect.succeed({ toMemberId: RECIPIENT_ID }) },
    } as never);

    return Effect.gen(function* () {
      const membersToNotify = NewDirectMessageNotification.membersToNotify(
        { messageId: MESSAGE_ID },
        { actorId: SENDER_ID },
      );

      expect(yield* membersToNotify).toStrictEqual([RECIPIENT_ID]);

      yield* addViewingPresence(RECIPIENT_ID, yield* Clock.currentTimeMillis);

      expect(yield* membersToNotify).toStrictEqual([]);
    }).pipe(Effect.provide(NotificationTestLayer(prismaLayer)));
  });

  it.effect("does not query without an actor", () => {
    const findFirst = vi.fn();
    const prismaLayer = Layer.succeed(PrismaService, {
      memberChatMessage: { findFirst },
    } as never);

    return Effect.gen(function* () {
      const { publications } = yield* observeRedisPublications({
        operation: notification.run({ messageId: MESSAGE_ID }, {}),
      });

      expect(findFirst).not.toHaveBeenCalled();
      expect(publications).toStrictEqual([]);
    }).pipe(Effect.provide(NotificationTestLayer(prismaLayer)));
  });
});

describe("NewDirectMessageNotification transient delivery", () => {
  it.effect("publishes a stable, normalized envelope without creating an inbox row", () => {
    const longTail = "x".repeat(230);
    const createManyAndReturn = vi.fn();
    const prismaLayer = makePrismaLayer({
      content: messageContent(longTail),
      createManyAndReturn,
    });

    return Effect.gen(function* () {
      const webPush = yield* WebPushTest;

      const { publications } = yield* observeRedisPublications({
        operation: notification.run({ messageId: MESSAGE_ID }, { actorId: SENDER_ID }),
      });

      expect(createManyAndReturn).not.toHaveBeenCalled();
      expect(publications).toHaveLength(1);
      expect(publications[0]?.channel).toBe(notificationKey(RECIPIENT_ID));
      const delivery = yield* Schema.decodeUnknown(NotificationDeliverySchema)(
        parse(publications[0]?.message ?? ""),
      );
      expect(delivery.organizationId).toBe("organization-1");
      const expectedBody = `${`Hello Fabia ${longTail}`.slice(0, 220)}…`;
      expect(delivery).toEqual(
        expect.objectContaining({
          id: MESSAGE_ID,
          memberId: RECIPIENT_ID,
          subject: "Ada sent you a direct message.",
          body: expectedBody,
          avatar: "https://apollo.cdn.reintersect.com/avatar-key__v/w128.webp",
          redirectUrl: `${appUrl}/people/${SENDER_ID}`,
          deleteKeys: [],
          readKeys: [NotificationKeys.conversation(SENDER_ID)],
          data: {
            actor: {
              id: SENDER_ID,
              firstName: "Ada",
              lastName: "Lovelace",
            },
            ephemeral: true,
            messageId: MESSAGE_ID,
            workflow: "new-direct-message",
            tags: ["messages"],
          },
          notificationType: "new-direct-message",
          tags: ["messages"],
        }),
      );
      expect(delivery.body).toHaveLength(221);
      expect(delivery.richBody).toBeNull();

      const sent = yield* webPush.getSentNotifications;
      expect(sent).toHaveLength(1);
      const pushPayload = yield* Schema.decodeUnknown(WebPushPayloadSchema)(
        parse(String(sent[0]?.payload)),
      );
      expect(pushPayload.data.organizationId).toBe("organization-1");
      expect(pushPayload.data.id).toBe(MESSAGE_ID);
    }).pipe(Effect.provide(NotificationTestLayer(prismaLayer)));
  });

  it.effect("publishes a rich body when the message contains a custom emoji", () => {
    const customEmoji = { type: "customEmoji", attrs: { id: "emoji-1", name: "party" } };
    const prismaLayer = makePrismaLayer({
      content: {
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: "Shipped " }, customEmoji] },
        ],
      },
    });

    return Effect.gen(function* () {
      const { publications } = yield* observeRedisPublications({
        operation: notification.run({ messageId: MESSAGE_ID }, { actorId: SENDER_ID }),
      });

      const delivery = yield* Schema.decodeUnknown(NotificationDeliverySchema)(
        parse(publications[0]?.message ?? ""),
      );
      expect(delivery.body).toBe("Shipped :party:");
      expect(delivery.richBody).toStrictEqual({
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: "Shipped " }, customEmoji] },
        ],
      });
      expect(delivery.richSubject).toBeNull();
    }).pipe(Effect.provide(NotificationTestLayer(prismaLayer)));
  });

  it.effect("suppresses Redis and Web Push when the recipient is viewing this DM", () => {
    const createManyAndReturn = vi.fn();
    const prismaLayer = makePrismaLayer({ createManyAndReturn });

    return Effect.gen(function* () {
      const now = yield* Clock.currentTimeMillis;
      yield* addViewingPresence(RECIPIENT_ID, now);
      const webPush = yield* WebPushTest;

      const { publications } = yield* observeRedisPublications({
        operation: notification.run({ messageId: MESSAGE_ID }, { actorId: SENDER_ID }),
      });

      expect(createManyAndReturn).not.toHaveBeenCalled();
      expect(publications).toStrictEqual([]);
      expect(yield* webPush.getSentNotifications).toStrictEqual([]);
    }).pipe(Effect.provide(NotificationTestLayer(prismaLayer)));
  });

  it.effect("suppresses Redis and Web Push when the recipient muted this DM", () => {
    const createManyAndReturn = vi.fn();
    const prismaLayer = makePrismaLayer({ createManyAndReturn, mutedAt: new Date() });

    return Effect.gen(function* () {
      const webPush = yield* WebPushTest;

      const { publications } = yield* observeRedisPublications({
        operation: notification.run({ messageId: MESSAGE_ID }, { actorId: SENDER_ID }),
      });

      expect(createManyAndReturn).not.toHaveBeenCalled();
      expect(publications).toStrictEqual([]);
      expect(yield* webPush.getSentNotifications).toStrictEqual([]);
    }).pipe(Effect.provide(NotificationTestLayer(prismaLayer)));
  });

  it.effect("asks only for a running mute, so an ended timed mute lets the alert through", () => {
    mutedConversationQueries.length = 0;
    const prismaLayer = makePrismaLayer();

    return Effect.gen(function* () {
      yield* observeRedisPublications({
        operation: notification.run({ messageId: MESSAGE_ID }, { actorId: SENDER_ID }),
      });

      expect(mutedConversationQueries).toStrictEqual([
        {
          where: {
            fromMemberId: SENDER_ID,
            toMemberId: RECIPIENT_ID,
            notificationsMutedAt: { not: null },
            OR: [
              { notificationsMutedUntil: null },
              { notificationsMutedUntil: { gt: expect.any(Date) } },
            ],
          },
          select: { id: true },
        },
      ]);
    }).pipe(Effect.provide(NotificationTestLayer(prismaLayer)));
  });

  it.effect("does not suppress when only the sender is viewing the DM", () => {
    const prismaLayer = makePrismaLayer();

    return Effect.gen(function* () {
      const now = yield* Clock.currentTimeMillis;
      yield* addViewingPresence(SENDER_ID, now);
      const webPush = yield* WebPushTest;

      const { publications } = yield* observeRedisPublications({
        operation: notification.run({ messageId: MESSAGE_ID }, { actorId: SENDER_ID }),
      });

      expect(publications).toStrictEqual([
        expect.objectContaining({ channel: notificationKey(RECIPIENT_ID) }),
      ]);
      expect(yield* webPush.getSentNotifications).toHaveLength(1);
    }).pipe(Effect.provide(NotificationTestLayer(prismaLayer)));
  });

  it.effect("does not suppress for stale recipient viewing presence", () => {
    const prismaLayer = makePrismaLayer();

    return Effect.gen(function* () {
      const now = yield* Clock.currentTimeMillis;
      const staleScore = now - Duration.toMillis(REALTIME_ACTIVITY_VIEWING_TTL) - 1;
      yield* addViewingPresence(RECIPIENT_ID, staleScore);
      const webPush = yield* WebPushTest;

      const { publications } = yield* observeRedisPublications({
        operation: notification.run({ messageId: MESSAGE_ID }, { actorId: SENDER_ID }),
      });

      expect(publications).toStrictEqual([
        expect.objectContaining({ channel: notificationKey(RECIPIENT_ID) }),
      ]);
      expect(yield* webPush.getSentNotifications).toHaveLength(1);
      expect(
        yield* runRedisCommand((redis) =>
          redis.zcard(messageViewingRedisKey(SENDER_ID, RECIPIENT_ID)),
        ),
      ).toBe(0);
    }).pipe(Effect.provide(NotificationTestLayer(prismaLayer)));
  });

  it.effect("fails open when the viewing-presence read fails", () => {
    const published: Array<{ channel: string; message: string }> = [];
    const pipeline = {
      publish: (channel: string, message: string) => {
        published.push({ channel, message });
        return pipeline;
      },
      exec: async () => [],
    };
    const redisLayer = Layer.succeed(RedisClient, {
      getConnection: {
        pipeline: () => pipeline,
        spop: () => Promise.resolve([]),
        zremrangebyscore: () => Promise.reject(new Error("presence read failed")),
        zrange: () => Promise.resolve([]),
      },
    } as never);
    const prismaLayer = makePrismaLayer();

    return Effect.gen(function* () {
      const webPush = yield* WebPushTest;

      yield* notification.run({ messageId: MESSAGE_ID }, { actorId: SENDER_ID });

      expect(published).toHaveLength(1);
      expect(yield* webPush.getSentNotifications).toHaveLength(1);
    }).pipe(
      Effect.provide(
        Layer.mergeAll(AnalyticsTestLayer, prismaLayer, redisLayer, S3TestLayer, WebPushTestLayer),
      ),
    );
  });
});

describe("messageViewingRedisKey", () => {
  it("is canonical regardless of DM direction", () => {
    expect(messageViewingRedisKey(SENDER_ID, RECIPIENT_ID)).toBe(
      messageViewingRedisKey(RECIPIENT_ID, SENDER_ID),
    );
  });
});

describe("directMessagePushBody", () => {
  const attachmentDoc = (nodeType: string): JSONContent => ({
    type: "doc",
    content: [{ type: nodeType, attrs: { src: "file-key" } }],
  });

  it("uses the message text when there is any", () => {
    expect(directMessagePushBody("  hello  ", attachmentDoc("image"))).toBe("hello");
  });

  it("falls back to 'Sent an image' for image-only messages", () => {
    expect(directMessagePushBody("", attachmentDoc("image"))).toBe("Sent an image");
    expect(directMessagePushBody("   ", attachmentDoc("image"))).toBe("Sent an image");
  });

  it("falls back to 'Sent an attachment' for other attachment-only messages", () => {
    expect(directMessagePushBody("", attachmentDoc("file"))).toBe("Sent an attachment");
  });

  it.effect("publishes the attachment placeholder for an attachment-only DM", () => {
    const prismaLayer = makePrismaLayer({
      content: { type: "doc", content: [{ type: "image", attrs: { src: "file-key" } }] },
    });

    return Effect.gen(function* () {
      const { publications } = yield* observeRedisPublications({
        operation: notification.run({ messageId: MESSAGE_ID }, { actorId: SENDER_ID }),
      });

      expect(publications).toHaveLength(1);
      const envelope = yield* Schema.decodeUnknown(NotificationDeliverySchema)(
        parse(publications[0]?.message ?? ""),
      );
      expect(envelope.body).toBe("Sent an image");
    }).pipe(Effect.provide(NotificationTestLayer(prismaLayer)));
  });
});
