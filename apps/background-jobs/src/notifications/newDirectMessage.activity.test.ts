import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
} from "@reintersect/database";
import { activitySubjectKey, messageViewingRedisKey } from "@reintersect/effect/schema";
import { RedisClientService as RedisClient } from "@reintersect/effect/services/redis";
import {
  AnalyticsTestLayer,
  RedisTestLayer,
  S3TestLayer,
  WebPushTest,
  WebPushTestLayer,
} from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer } from "effect";
import { NewDirectMessageNotification } from "./newDirectMessage";

const DOC = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "Launch at noon?" }] }],
};

const TestLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  AnalyticsTestLayer,
  RedisTestLayer,
  S3TestLayer,
  WebPushTestLayer,
);

const send = (at: Date) =>
  Effect.flatMap(PrismaService, (db) =>
    db.memberChatMessage.create({
      data: {
        content: DOC,
        fromMemberId: FABIA_MEMBER_ID,
        toMemberId: BRUNO_MEMBER_ID,
        createdAt: at,
      },
      select: { id: true },
    }),
  );

const brunoRow = Effect.flatMap(PrismaService, (db) =>
  db.activityItem.findUniqueOrThrow({
    where: {
      memberId_subjectKey: {
        memberId: BRUNO_MEMBER_ID,
        subjectKey: activitySubjectKey("dm", FABIA_MEMBER_ID),
      },
    },
    select: { unread: true, hasOpenRequest: true, lastStreamKey: true },
  }),
);

const run = (messageId: string) =>
  NewDirectMessageNotification.run({ messageId }, { actorId: FABIA_MEMBER_ID });

describe("NewDirectMessageNotification Activity", () => {
  it.live(
    "keeps a recipient who has the DM open current but read and silent, and alerts one who doesn't",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const redis = yield* RedisClient;
        const webPush = yield* WebPushTest;

        yield* db.userWebPushSubscription.create({
          data: {
            userId: BRUNO_USER_ID,
            endpoint: "https://push.example.test/bruno",
            keysAuth: "auth",
            keysP256dh: "p256dh",
          },
        });

        const now = Date.now();
        const viewed = yield* send(new Date(now - 2000));

        yield* Effect.promise(() =>
          redis.getConnection.zadd(
            messageViewingRedisKey(FABIA_MEMBER_ID, BRUNO_MEMBER_ID),
            now,
            `${BRUNO_MEMBER_ID}:connection-1`,
          ),
        );
        yield* run(viewed.id);

        const whileViewing = yield* brunoRow;
        const pushedWhileViewing = (yield* webPush.getSentNotifications).length;

        yield* Effect.promise(() =>
          redis.getConnection.del(messageViewingRedisKey(FABIA_MEMBER_ID, BRUNO_MEMBER_ID)),
        );

        const away = yield* send(new Date(now - 1000));

        yield* run(away.id);

        expect(whileViewing).toMatchObject({ unread: false });
        expect(whileViewing.lastStreamKey).not.toBeNull();
        expect(pushedWhileViewing).toBe(0);
        expect(yield* brunoRow).toMatchObject({ unread: true, hasOpenRequest: true });
        expect((yield* webPush.getSentNotifications).length).toBe(1);
      }).pipe(Effect.provide(TestLayer)),
    { timeout: 60_000 },
  );
});
