import type { SendLiveKitDataOptions } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { CALL_RECORD_TOPIC } from "@reintersect/effect/schema";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { Effect } from "effect";
import { CallsConfigProvider, callRoutesTestLayer, FABIA_AUTH, seedCall } from "./callTestFixtures";
import { setCallOffRecord } from "./offRecord";

const BRUNO_AUTH = {
  member: {
    id: BRUNO_MEMBER_ID,
    role: "owner",
    userId: BRUNO_USER_ID,
    organizationId: REINTERSECT_ORG_ID,
    createdAt: new Date(0),
  },
  org: { id: REINTERSECT_ORG_ID, name: "Reintersect" },
  user: { id: BRUNO_USER_ID, email: "bruno@example.com", firstName: "Bruno", lastName: null },
  session: { userId: BRUNO_USER_ID },
};

const relayed: SendLiveKitDataOptions[] = [];

const provideCalls = <A, E, R>(self: Effect.Effect<A, E, R>) =>
  self.pipe(
    Effect.withConfigProvider(CallsConfigProvider),
    Effect.provide(
      callRoutesTestLayer({
        liveKit: {
          sendData: (options: SendLiveKitDataOptions) => Effect.sync(() => relayed.push(options)),
        },
      }),
    ),
  );

interface SeedPresentCallOptions {
  readonly status?: "live" | "ended";
  readonly present?: boolean;
}

const seedPresentCall = Effect.fn("test.seedOffRecordCall")(function* ({
  status = "live",
  present = true,
}: SeedPresentCallOptions = {}) {
  const db = yield* PrismaService;

  const callId = createId();
  const call = yield* seedCall({ callId, status, startedAt: new Date(0) });

  yield* Effect.forEach([BRUNO_MEMBER_ID, FABIA_MEMBER_ID], (memberId) =>
    db.callParticipant.create({
      data: { callId, kind: "member", identity: `member:${memberId}`, memberId, present },
    }),
  );

  return call;
});

const toggledEvents = PosthogTest.pipe(
  Effect.flatMap(({ getCapturedEvents }) => getCapturedEvents),
  Effect.map((events) => events.filter(({ event }) => event === "call_off_record_toggled")),
);

describe("setCallOffRecord", () => {
  it.effect("takes the call off the record and back, telling the room each time", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const call = yield* seedPresentCall();
      const off = yield* setCallOffRecord({ auth: BRUNO_AUTH, callId: call.id, offRecord: true });
      const stored = yield* db.call.findUniqueOrThrow({ where: { id: call.id } });
      const on = yield* setCallOffRecord({ auth: BRUNO_AUTH, callId: call.id, offRecord: false });
      const periods = yield* db.callOffRecordPeriod.findMany({ where: { callId: call.id } });
      const resumed = yield* db.call.findUniqueOrThrow({ where: { id: call.id } });

      expect(off.offRecordSince).toBe(stored.offRecordSince?.getTime());
      expect(on).toStrictEqual({ offRecordSince: null });
      expect(resumed.offRecordSince).toBeNull();
      expect(periods).toMatchObject([
        {
          startedById: BRUNO_MEMBER_ID,
          endedById: BRUNO_MEMBER_ID,
          startedAt: stored.offRecordSince,
        },
      ]);
      expect(periods[0]?.endedAt).not.toBeNull();
      expect(
        relayed
          .filter(({ room }) => room === call.roomName)
          .map(({ topic, payload, destinationIdentities }) => ({
            topic,
            payload,
            destinationIdentities,
          })),
      ).toStrictEqual([
        {
          topic: CALL_RECORD_TOPIC,
          payload: { offRecord: true, since: off.offRecordSince, byName: "Bruno" },
          destinationIdentities: undefined,
        },
        {
          topic: CALL_RECORD_TOPIC,
          payload: { offRecord: false, since: null, byName: "Bruno" },
          destinationIdentities: undefined,
        },
      ]);
      expect(
        (yield* toggledEvents)
          .filter(({ properties }) => properties?.call_id === call.id)
          .map(({ properties }) => properties?.on),
      ).toStrictEqual([true, false]);
    }).pipe(provideCalls),
  );

  it.effect("keeps one open period when asked twice and counts the change once", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const call = yield* seedPresentCall();
      const first = yield* setCallOffRecord({ auth: BRUNO_AUTH, callId: call.id, offRecord: true });
      const again = yield* setCallOffRecord({ auth: BRUNO_AUTH, callId: call.id, offRecord: true });

      expect(again).toStrictEqual(first);
      expect(yield* db.callOffRecordPeriod.count({ where: { callId: call.id } })).toBe(1);
      expect(
        (yield* toggledEvents).filter(({ properties }) => properties?.call_id === call.id),
      ).toHaveLength(1);
    }).pipe(provideCalls),
  );

  it.effect("refuses anyone but the organiser or a circle admin", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const call = yield* seedPresentCall();
      const error = yield* setCallOffRecord({
        auth: FABIA_AUTH,
        callId: call.id,
        offRecord: true,
      }).pipe(Effect.flip);

      expect(error).toMatchObject({ _tag: "CallAccessDeniedError", reason: "notAllowed" });
      expect(yield* db.callOffRecordPeriod.count({ where: { callId: call.id } })).toBe(0);
    }).pipe(provideCalls),
  );

  it.effect("refuses an organiser who isn't in the call, and a call that has ended", () =>
    Effect.gen(function* () {
      const away = yield* seedPresentCall({ present: false });
      const ended = yield* seedPresentCall({ status: "ended" });
      const toggle = (callId: string) =>
        setCallOffRecord({ auth: BRUNO_AUTH, callId, offRecord: true }).pipe(Effect.flip);

      expect(yield* toggle(away.id)).toMatchObject({
        _tag: "CallOffRecordRefusedError",
        reason: "notPresent",
      });
      expect(yield* toggle(ended.id)).toMatchObject({
        _tag: "CallOffRecordRefusedError",
        reason: "notLive",
      });
    }).pipe(provideCalls),
  );
});
