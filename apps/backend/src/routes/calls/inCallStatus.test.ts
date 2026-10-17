import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { FABIA_MEMBER_ID, PrismaService } from "@reintersect/database";
import { memberPresence, memberPresenceSelect } from "@reintersect/database/turnState";
import {
  applySessionJoined,
  applySessionLeft,
  markCallEnded,
  reconcileSessions,
} from "@reintersect/effect/calls";
import { Effect } from "effect";
import { CallRoutesTestLayer, CallsConfigProvider, seedCall } from "./callTestFixtures";

const FABIA_IDENTITY = `member:${FABIA_MEMBER_ID}`;

const inCallSince = Effect.fn("inCallStatusTest.inCallSince")(function* () {
  const db = yield* PrismaService;

  const member = yield* db.member.findUniqueOrThrow({
    where: { id: FABIA_MEMBER_ID },
    select: memberPresenceSelect,
  });

  return memberPresence(member).inCallSince;
});

interface SessionOptions {
  readonly callId: string;
  readonly participantSid: string;
  readonly nowMs: number;
}

const join = ({ callId, participantSid, nowMs }: SessionOptions) =>
  applySessionJoined({
    callId,
    participantSid,
    identity: FABIA_IDENTITY,
    displayName: "Fabia",
    nowMs,
  });

const leave = ({ callId, participantSid, nowMs }: SessionOptions) =>
  applySessionLeft({ callId, participantSid, reason: "participant_left", nowMs });

const liveCall = Effect.fn("inCallStatusTest.liveCall")(function* () {
  const callId = createId();

  yield* seedCall({ callId, status: "live", startedAt: new Date(0) });

  return callId;
});

describe("member in-call status", () => {
  it.effect("marks a member in a call when they join and clears it when they leave", () =>
    Effect.gen(function* () {
      const callId = yield* liveCall();

      expect(yield* inCallSince()).toBeNull();

      yield* join({ callId, participantSid: "PA_one", nowMs: 1000 });

      expect(yield* inCallSince()).toStrictEqual(new Date(1000));

      yield* leave({ callId, participantSid: "PA_one", nowMs: 2000 });

      expect(yield* inCallSince()).toBeNull();
    }).pipe(Effect.withConfigProvider(CallsConfigProvider), Effect.provide(CallRoutesTestLayer)),
  );

  it.effect("keeps the first join time when the member reconnects from a second device", () =>
    Effect.gen(function* () {
      const callId = yield* liveCall();

      yield* join({ callId, participantSid: "PA_laptop", nowMs: 1000 });
      yield* join({ callId, participantSid: "PA_phone", nowMs: 1500 });
      yield* leave({ callId, participantSid: "PA_laptop", nowMs: 2000 });

      expect(yield* inCallSince()).toStrictEqual(new Date(1000));

      yield* leave({ callId, participantSid: "PA_phone", nowMs: 2500 });

      expect(yield* inCallSince()).toBeNull();
    }).pipe(Effect.withConfigProvider(CallsConfigProvider), Effect.provide(CallRoutesTestLayer)),
  );

  it.effect("stays in a call until the member has left the last of two calls", () =>
    Effect.gen(function* () {
      const first = yield* liveCall();
      const second = yield* liveCall();

      yield* join({ callId: first, participantSid: "PA_first", nowMs: 1000 });
      yield* join({ callId: second, participantSid: "PA_second", nowMs: 2000 });
      yield* leave({ callId: first, participantSid: "PA_first", nowMs: 3000 });

      expect(yield* inCallSince()).toStrictEqual(new Date(1000));

      yield* leave({ callId: second, participantSid: "PA_second", nowMs: 4000 });

      expect(yield* inCallSince()).toBeNull();
    }).pipe(Effect.withConfigProvider(CallsConfigProvider), Effect.provide(CallRoutesTestLayer)),
  );

  it.effect("clears a member who dropped without a leave event once sessions reconcile", () =>
    Effect.gen(function* () {
      const callId = yield* liveCall();

      yield* join({ callId, participantSid: "PA_dropped", nowMs: 1000 });
      yield* reconcileSessions({ callId, liveParticipants: [], nowMs: 5000 });

      expect(yield* inCallSince()).toBeNull();
    }).pipe(Effect.withConfigProvider(CallsConfigProvider), Effect.provide(CallRoutesTestLayer)),
  );

  it.effect("clears everyone still present when the call ends", () =>
    Effect.gen(function* () {
      const callId = yield* liveCall();

      yield* join({ callId, participantSid: "PA_present", nowMs: 1000 });
      yield* markCallEnded({ callId, reason: "roomFinished", endedById: null, nowMs: 6000 });

      expect(yield* inCallSince()).toBeNull();
    }).pipe(Effect.withConfigProvider(CallsConfigProvider), Effect.provide(CallRoutesTestLayer)),
  );

  it.effect("ignores stale presence left on a call that already ended", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const ended = createId();
      const live = yield* liveCall();

      yield* seedCall({ callId: ended, status: "ended", startedAt: new Date(0) });
      yield* db.callParticipant.create({
        data: {
          callId: ended,
          identity: FABIA_IDENTITY,
          kind: "member",
          memberId: FABIA_MEMBER_ID,
          present: true,
        },
      });

      yield* join({ callId: live, participantSid: "PA_live", nowMs: 1000 });
      yield* leave({ callId: live, participantSid: "PA_live", nowMs: 2000 });

      expect(yield* inCallSince()).toBeNull();
    }).pipe(Effect.withConfigProvider(CallsConfigProvider), Effect.provide(CallRoutesTestLayer)),
  );
});
