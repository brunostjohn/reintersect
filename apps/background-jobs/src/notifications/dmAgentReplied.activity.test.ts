import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
} from "@reintersect/database";
import {
  AnalyticsTestLayer,
  RedisTestLayer,
  S3TestLayer,
  WebPushTest,
  WebPushTestLayer,
} from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer } from "effect";
import { DmAgentRepliedNotification } from "./dmAgentReplied";

const ANSWER = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "The launch is at noon." }] }],
};

const TestLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  AnalyticsTestLayer,
  RedisTestLayer,
  S3TestLayer,
  WebPushTestLayer,
);

const itemsOf = (memberId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.activityItem.findMany({
      where: { memberId },
      select: { subjectKey: true, reason: true, unread: true, openRequests: true },
    }),
  );

describe("DmAgentRepliedNotification Activity", () => {
  it.live(
    "puts the answer in the asker's Needs you, pushes them, and leaves the partner alone",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const webPush = yield* WebPushTest;

        yield* db.userWebPushSubscription.create({
          data: {
            userId: BRUNO_USER_ID,
            endpoint: "https://push.example.test/bruno-agent",
            keysAuth: "auth",
            keysP256dh: "p256dh",
          },
        });

        const answer = yield* db.memberChatMessage.create({
          data: {
            content: ANSWER,
            fromMemberId: BRUNO_MEMBER_ID,
            toMemberId: FABIA_MEMBER_ID,
            kind: "agent",
            createdAt: new Date(Date.now() - 1000),
          },
          select: { id: true },
        });

        yield* DmAgentRepliedNotification.run({ messageId: answer.id }, {});

        expect(yield* itemsOf(BRUNO_MEMBER_ID)).toMatchObject([
          {
            subjectKey: `dm:${FABIA_MEMBER_ID}`,
            reason: "agentAnswered",
            unread: true,
            openRequests: [{ reason: "agentAnswered" }],
          },
        ]);
        expect(yield* itemsOf(FABIA_MEMBER_ID)).toStrictEqual([]);
        expect((yield* webPush.getSentNotifications).length).toBe(1);
      }).pipe(Effect.provide(TestLayer)),
    { timeout: 60_000 },
  );
});
