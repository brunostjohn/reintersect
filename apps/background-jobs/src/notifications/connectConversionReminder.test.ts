import { describe, expect, it } from "@effect/vitest";
import { BRUNO_USER_ID, PrismaService, SANDBOX_ORG_ID } from "@reintersect/database";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { WebPushTestLayer } from "@reintersect/effect/test";
import { Array, Duration, Effect, Layer, TestClock } from "effect";
import {
  connectTestLayer,
  SLACK_PEER_ID,
  seedConnection,
  TARGET_PEER_ID,
} from "#connect/testFixtures";
import { ConnectConversionReminderNotification } from "#notifications/connectConversionReminder";

const NOW = Date.parse("2026-09-28T12:00:00.000Z");

const testLayer = Layer.mergeAll(
  connectTestLayer,
  Layer.succeed(RedisClientService, {} as never),
  WebPushTestLayer,
);

const PAYLOAD = { peerId: TARGET_PEER_ID, window: "7d" } as const;

const DEFERRED = { deferDelivery: true };

const reminderRows = Effect.flatMap(PrismaService, (db) =>
  db.notification.findMany({
    where: { notificationType: "connect-conversion-reminder" },
    orderBy: { createdAt: "asc" },
  }),
);

const setup = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* TestClock.setTime(NOW);
  yield* seedConnection;
  yield* db.teamConnectionPeer.update({
    where: { id: SLACK_PEER_ID },
    data: { chatChannelName: "launch" },
  });
  yield* db.teamConnectionPeer.update({
    where: { id: TARGET_PEER_ID },
    data: {
      organizationId: SANDBOX_ORG_ID,
      convertedFromPeerId: SLACK_PEER_ID,
      transitionEndsAt: new Date(NOW + Duration.toMillis(Duration.hours(156))),
    },
  });

  const owner = yield* db.member.findFirstOrThrow({
    where: { organizationId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
    select: { id: true },
  });

  return owner.id;
});

describe("connect-conversion-reminder", () => {
  it.effect("reaches only the converted workspace's owners and admins", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const ownerId = yield* setup;

      const recipients = yield* ConnectConversionReminderNotification.membersToNotify(PAYLOAD, {});
      const hostOrgMembers = yield* db.member.findMany({
        where: { organizationId: { not: SANDBOX_ORG_ID }, id: { in: recipients } },
      });

      expect(recipients).toStrictEqual([ownerId]);
      expect(hostOrgMembers).toStrictEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("names the days left and the Slack channel and deep links to the copy", () =>
    Effect.gen(function* () {
      const ownerId = yield* setup;

      yield* ConnectConversionReminderNotification.run(PAYLOAD, DEFERRED);

      expect(yield* reminderRows).toMatchObject([
        {
          memberId: ownerId,
          subject: "7 days left to choose for Peer",
          body: "Peer still syncs with #launch in Slack. Choose where the conversation continues. If you don't choose, it stays in Slack and your copy becomes read-only.",
          deleteKeys: ["team::connect-peer-team"],
          readKeys: ["team::connect-peer-team"],
          redirectUrl: expect.stringMatching(/\/circles\/connect-peer-team$/),
          data: { peerId: TARGET_PEER_ID, window: "7d", workflow: "connect-conversion-reminder" },
        },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("stores one row per admin however often the reminder runs", () =>
    Effect.gen(function* () {
      const ownerId = yield* setup;

      yield* ConnectConversionReminderNotification.run(PAYLOAD, DEFERRED);
      yield* ConnectConversionReminderNotification.run(PAYLOAD, DEFERRED);

      expect(Array.map(yield* reminderRows, ({ memberId }) => memberId)).toStrictEqual([ownerId]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("sends nothing once the transition closed", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;
      yield* db.teamConnectionPeer.update({
        where: { id: SLACK_PEER_ID },
        data: { status: "disconnected", statusReason: "converted" },
      });
      yield* ConnectConversionReminderNotification.run(PAYLOAD, DEFERRED);

      expect(
        yield* ConnectConversionReminderNotification.membersToNotify(PAYLOAD, {}),
      ).toStrictEqual([]);
      expect(yield* reminderRows).toStrictEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );
});
