import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import {
  AnalyticsTestLayer,
  RedisTestLayer,
  S3TestLayer,
  WebPushTestLayer,
} from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { CallSummaryReadyNotification } from "./callSummaryReady";
import { NotificationRelevanceScheduling } from "./relevance";

vi.mock("#memory/extrasFlag", async () => {
  const { Effect: EffectModule } = await import("effect");

  return {
    logMemoryExtrasOff: () => EffectModule.void,
    memoryExtrasEnabled: () => EffectModule.succeed(false),
    memoryExtrasOn: () => EffectModule.succeed(false),
  };
});

const TestLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  AnalyticsTestLayer,
  RedisTestLayer,
  S3TestLayer,
  WebPushTestLayer,
  Layer.succeed(NotificationRelevanceScheduling, { schedule: () => Effect.void }),
);

const seedCircleCall = Effect.fn("test.seedCircleCall")(function* (cardTitle: string) {
  const db = yield* PrismaService;

  yield* db.teamMember.updateMany({
    where: { teamId: ALL_HANDS_TEAM_ID, memberId: { in: [BRUNO_MEMBER_ID, FABIA_MEMBER_ID] } },
    data: { notificationMode: "all", joinedAt: new Date(), disabled: false },
  });
  yield* db.conversationCard.upsert({
    where: { id: ALL_HANDS_DISCUSSION_POST_ID },
    create: {
      id: ALL_HANDS_DISCUSSION_POST_ID,
      teamId: ALL_HANDS_TEAM_ID,
      titleText: cardTitle,
      titleSource: "machine",
    },
    update: { titleText: cardTitle, titleSource: "machine" },
  });

  const call = yield* db.call.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      teamId: ALL_HANDS_TEAM_ID,
      postId: ALL_HANDS_DISCUSSION_POST_ID,
      createdById: FABIA_MEMBER_ID,
      shareToken: createId(),
      roomName: createId(),
      status: "ended",
      startedAt: new Date(Date.now() - 600_000),
      summary: { headline: "Ship the annual plan first" } as never,
    },
    select: { id: true },
  });

  yield* db.callParticipant.createMany({
    data: [
      {
        callId: call.id,
        kind: "member",
        identity: `member:${FABIA_MEMBER_ID}`,
        memberId: FABIA_MEMBER_ID,
        firstJoinedAt: new Date(Date.now() - 600_000),
      },
      {
        callId: call.id,
        kind: "member",
        identity: `member:${BRUNO_MEMBER_ID}`,
        memberId: BRUNO_MEMBER_ID,
        invitedAt: new Date(Date.now() - 900_000),
      },
    ],
  });

  return call.id;
});

const callRowsOf = (memberId: string, callId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.activityItem.findMany({
      where: { memberId, subjectKey: `call:${callId}` },
      select: { reason: true, title: true, titleByMachine: true },
    }),
  );

describe("CallSummaryReadyNotification Activity", () => {
  it.live(
    "files a call summary only for members who were in the call, titled by its conversation",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const callId = yield* seedCircleCall("Pricing review");

        yield* CallSummaryReadyNotification.run({ callId }, {});

        const participants = yield* db.callParticipant.findMany({
          where: { callId, firstJoinedAt: { not: null } },
          select: { memberId: true },
        });
        const notified = yield* db.notification.findMany({
          where: { notificationType: "call-summary-ready", deleteKeys: { has: `call::${callId}` } },
          select: { memberId: true },
        });

        expect(yield* callRowsOf(FABIA_MEMBER_ID, callId)).toStrictEqual([
          { reason: "callSummary", title: "Pricing review", titleByMachine: true },
        ]);
        expect(participants).toStrictEqual([{ memberId: FABIA_MEMBER_ID }]);
        expect(yield* callRowsOf(BRUNO_MEMBER_ID, callId)).toStrictEqual([]);
        expect(notified).toStrictEqual([{ memberId: FABIA_MEMBER_ID }]);
      }).pipe(Effect.provide(TestLayer)),
    { timeout: 60_000 },
  );

  it.live(
    "titles the row by the summary headline while a meeting's own conversation is still untitled",
    () =>
      Effect.gen(function* () {
        const callId = yield* seedCircleCall("");

        yield* CallSummaryReadyNotification.run({ callId }, {});

        expect(yield* callRowsOf(FABIA_MEMBER_ID, callId)).toStrictEqual([
          { reason: "callSummary", title: "Ship the annual plan first", titleByMachine: true },
        ]);
      }).pipe(Effect.provide(TestLayer)),
    { timeout: 60_000 },
  );
});
