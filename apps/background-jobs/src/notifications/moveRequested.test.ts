import type { RedisClientService, S3Service, WebPush } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
} from "@reintersect/database";
import { messageViewingRedisKey } from "@reintersect/effect/schema";
import {
  AnalyticsTestLayer,
  observeRedisPublications,
  RedisTestLayer,
  runRedisCommand,
  S3TestLayer,
  WebPushTest,
  WebPushTestLayer,
} from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Clock, Effect, Layer } from "effect";
import { vi } from "vitest";
import { notificationKey } from "#lib/notifications/util";
import { MoveRequestActivitySource } from "#notifications/activitySources";
import {
  MOVE_REQUESTED_NOTIFICATION,
  MoveRequestedNotification,
} from "#notifications/moveRequested";

vi.mock(
  "#activity/notificationSignals",
  async () => (await import("#testFixtures/activitySignals")).everyRecipientNeedsYou,
);

interface RunnableNotification {
  run: (
    payload: { moveRequestId: string },
    context: { actorId?: string },
  ) => Effect.Effect<unknown, unknown, PrismaService | RedisClientService | S3Service | WebPush>;
}

const notification = MoveRequestedNotification as unknown as RunnableNotification;

const PendingMove = Layer.succeed(
  MoveRequestActivitySource,
  MoveRequestActivitySource.of({
    load: () =>
      Effect.succeedSome({
        approverMemberId: BRUNO_MEMBER_ID,
        requesterMemberId: FABIA_MEMBER_ID,
        requesterFirstName: "Fabia",
        circleName: "All hands",
        status: "pending",
        redirectUrl: "https://app.example.test/people/fabia",
      }),
  }),
);

const MoveTestLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  AnalyticsTestLayer,
  RedisTestLayer,
  S3TestLayer,
  WebPushTestLayer,
  PendingMove,
);

const subscribeBruno = Effect.flatMap(PrismaService, (db) =>
  db.userWebPushSubscription.create({
    data: {
      userId: BRUNO_USER_ID,
      endpoint: "https://push.example.test/bruno",
      keysAuth: "auth",
      keysP256dh: "p256dh",
    },
  }),
);

const requestMove = Effect.gen(function* () {
  const db = yield* PrismaService;
  const webPush = yield* WebPushTest;

  const { publications } = yield* observeRedisPublications({
    operation: notification.run({ moveRequestId: "move-1" }, { actorId: FABIA_MEMBER_ID }),
  });
  const rows = yield* db.notification.findMany({
    where: { memberId: BRUNO_MEMBER_ID, notificationType: MOVE_REQUESTED_NOTIFICATION },
    select: { isRead: true },
  });

  return {
    rows,
    published: publications.filter(({ channel }) => channel === notificationKey(BRUNO_MEMBER_ID))
      .length,
    pushed: (yield* webPush.getSentNotifications).length,
  };
});

describe("MoveRequestedNotification", () => {
  it.effect(
    "asks the other person with a push while they're elsewhere",
    () =>
      Effect.gen(function* () {
        yield* subscribeBruno;

        expect(yield* requestMove).toStrictEqual({
          rows: [{ isRead: false }],
          published: 1,
          pushed: 1,
        });
      }).pipe(Effect.provide(MoveTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps the request but sends no toast or push while they have the DM open",
    () =>
      Effect.gen(function* () {
        yield* subscribeBruno;
        const now = yield* Clock.currentTimeMillis;

        yield* runRedisCommand((redis) =>
          redis.zadd(
            messageViewingRedisKey(FABIA_MEMBER_ID, BRUNO_MEMBER_ID),
            now,
            `${BRUNO_MEMBER_ID}:connection-1`,
          ),
        );

        expect(yield* requestMove).toStrictEqual({
          rows: [{ isRead: false }],
          published: 0,
          pushed: 0,
        });
      }).pipe(Effect.provide(MoveTestLayer)),
    { timeout: 60_000 },
  );
});
