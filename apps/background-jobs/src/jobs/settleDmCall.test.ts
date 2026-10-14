import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { LiveKit } from "@reintersect/effect/services";
import { AnalyticsTestLayer } from "@reintersect/effect/test";
import { Effect, Layer, Option } from "effect";
import { CallTestLayer } from "#calls/callTestFixtures";
import { CallSideEffectsLive } from "#calls/sideEffects";
import { SettleDmCall } from "#jobs/settleDmCall";
import { CallSchedulingTest } from "#testFixtures/callScheduling";
import { NotificationsTest } from "#testFixtures/notifications";

const LiveKitTestLayer = Layer.succeed(LiveKit, {
  deleteRoom: () => Effect.void,
  sendData: () => Effect.void,
} as unknown as LiveKit);

const testLayer = Layer.mergeAll(CallSideEffectsLive, LiveKitTestLayer, AnalyticsTestLayer).pipe(
  Layer.provideMerge(CallTestLayer),
);

const [MEMBER_A, MEMBER_B] = [BRUNO_MEMBER_ID, FABIA_MEMBER_ID].sort();

interface SeedDmCallOptions {
  readonly callId: string;
  readonly status: "scheduled" | "live";
  readonly ringOutcome?: "answered" | "declined";
}

const seedDmCall = Effect.fn("test.seedDmCall")(function* ({
  callId,
  status,
  ringOutcome,
}: SeedDmCallOptions) {
  const db = yield* PrismaService;

  yield* db.call.create({
    data: {
      id: callId,
      organizationId: REINTERSECT_ORG_ID,
      dmMemberAId: MEMBER_A,
      dmMemberBId: MEMBER_B,
      ringOutcome,
      createdById: BRUNO_MEMBER_ID,
      status,
      startedAt: status === "live" ? new Date() : null,
      shareToken: `${callId}-share`,
      roomName: `call_${callId}`,
    },
  });
});

const settled = (callId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    Effect.all({
      call: db.call.findUniqueOrThrow({
        where: { id: callId },
        select: { status: true, ringOutcome: true, endReason: true, endedById: true },
      }),
      rows: db.memberChatMessage.findMany({
        where: { callId, kind: "call" },
        select: { systemData: true, fromMemberId: true, toMemberId: true },
      }),
    }),
  );

const missedNotifications = Effect.flatMap(NotificationsTest, (test) =>
  Effect.map(test.getScheduledNotifications, (sent) =>
    sent.filter(({ id }) => id === "call-missed"),
  ),
);

describe("SettleDmCall", () => {
  it.effect(
    "turns an unanswered ring into a missed call once",
    () =>
      Effect.gen(function* () {
        const scheduling = yield* CallSchedulingTest;

        yield* seedDmCall({ callId: "dm-timeout", status: "live" });

        yield* SettleDmCall.run({ callId: "dm-timeout", trigger: "timeout" }, Option.none());
        yield* SettleDmCall.run({ callId: "dm-timeout", trigger: "timeout" }, Option.none());

        const { call, rows } = yield* settled("dm-timeout");
        const notifications = yield* missedNotifications;

        expect(call).toMatchObject({
          status: "ended",
          ringOutcome: "missed",
          endReason: "neverJoined",
        });
        expect(rows).toStrictEqual([
          {
            systemData: { type: "call", phase: "missed" },
            fromMemberId: BRUNO_MEMBER_ID,
            toMemberId: FABIA_MEMBER_ID,
          },
        ]);
        expect(new Set(notifications.map(({ idempotencyKey }) => idempotencyKey))).toStrictEqual(
          new Set(["call-missed:dm-timeout"]),
        );
        expect(yield* scheduling.getScheduled).toContainEqual({
          kind: "dmCallSettle",
          options: { callId: "dm-timeout", trigger: "ended", delayMs: 0 },
        });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "ends a declined call as ended by the callee without a missed call",
    () =>
      Effect.gen(function* () {
        yield* seedDmCall({ callId: "dm-declined", status: "live", ringOutcome: "declined" });

        yield* SettleDmCall.run({ callId: "dm-declined", trigger: "declined" }, Option.none());
        yield* SettleDmCall.run({ callId: "dm-declined", trigger: "ended" }, Option.none());

        const { call, rows } = yield* settled("dm-declined");

        expect(call).toMatchObject({
          status: "ended",
          ringOutcome: "declined",
          endReason: "endedByMember",
          endedById: FABIA_MEMBER_ID,
        });
        expect(rows).toStrictEqual([
          {
            systemData: { type: "call", phase: "ended" },
            fromMemberId: BRUNO_MEMBER_ID,
            toMemberId: FABIA_MEMBER_ID,
          },
        ]);
        expect(yield* missedNotifications).toStrictEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves an answered call alone until it ends",
    () =>
      Effect.gen(function* () {
        yield* seedDmCall({ callId: "dm-answered", status: "live", ringOutcome: "answered" });

        yield* SettleDmCall.run({ callId: "dm-answered", trigger: "timeout" }, Option.none());

        const { call, rows } = yield* settled("dm-answered");

        expect(call).toMatchObject({ status: "live", ringOutcome: "answered" });
        expect(rows).toStrictEqual([]);
        expect(yield* missedNotifications).toStrictEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
