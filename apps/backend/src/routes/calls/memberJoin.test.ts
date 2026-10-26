import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest, NotificationsTest } from "@reintersect/background-jobs/test";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
} from "@reintersect/database";
import { LiveKitError, type MintLiveKitTokenOptions } from "@reintersect/effect/services";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { Duration, Effect, Ref, TestClock } from "effect";
import {
  CallRoutesTestLayer,
  CallsConfigProvider,
  callRoutesTestLayer,
  FABIA_AUTH,
  LIVEKIT_TEST_URL,
  seedCall,
  seedDmCall,
} from "./callTestFixtures";
import { joinCallAsMember } from "./memberJoin";

const seedRingingCall = (callId: string, ringOutcome: "declined" | "missed" | null = null) =>
  seedDmCall({
    callId,
    status: "live",
    callerId: BRUNO_MEMBER_ID,
    calleeId: FABIA_MEMBER_ID,
    ringOutcome,
    startedAt: new Date(0),
    presentMemberCount: 1,
  });

const AUSTIN_AUTH = {
  ...FABIA_AUTH,
  member: { ...FABIA_AUTH.member, id: AUSTIN_MEMBER_ID },
};

interface SeedLiveCallOptions {
  readonly callId: string;
  readonly origin: "call" | "room";
  readonly createdById: string;
}

const seedLiveCall = Effect.fn("test.seedLiveCall")(function* ({
  callId,
  origin,
  createdById,
}: SeedLiveCallOptions) {
  const db = yield* PrismaService;

  yield* seedCall({ callId, status: "live", startedAt: new Date(0), presentMemberCount: 1 });
  yield* db.call.update({ where: { id: callId }, data: { origin, createdById } });
});

const recordMints = () => {
  const minted = Ref.unsafeMake<ReadonlyArray<MintLiveKitTokenOptions>>([]);
  const layer = callRoutesTestLayer({
    liveKit: {
      mintToken: (options) =>
        Ref.update(minted, (all) => [...all, options]).pipe(Effect.as("livekit-token")),
    },
  });

  return { minted, layer };
};

describe("joinCallAsMember in a DM call", () => {
  it.effect(
    "lets the callee in and marks the ring answered",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const callId = createId();

        yield* seedRingingCall(callId);
        yield* joinCallAsMember({ callId, auth: FABIA_AUTH });

        const call = yield* db.call.findUniqueOrThrow({ where: { id: callId } });

        expect(call.ringOutcome).toBe("answered");
        expect(yield* posthog.getCapturedEvents).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              event: "dm_call_ring_outcome",
              properties: expect.objectContaining({ call_id: callId, outcome: "answered" }),
            }),
          ]),
        );
      },
      Effect.withConfigProvider(CallsConfigProvider),
      Effect.provide(CallRoutesTestLayer),
    ),
  );

  it.effect(
    "refuses someone outside the pair",
    Effect.fn(
      function* () {
        const callId = createId();

        yield* seedRingingCall(callId);

        const error = yield* joinCallAsMember({ callId, auth: AUSTIN_AUTH }).pipe(Effect.flip);

        expect(error).toMatchObject({ _tag: "CallAccessDeniedError", callId, reason: "notMember" });
      },
      Effect.withConfigProvider(CallsConfigProvider),
      Effect.provide(CallRoutesTestLayer),
    ),
  );

  it.effect(
    "refuses to join a ring that was already declined",
    Effect.fn(
      function* () {
        const callId = createId();

        yield* seedRingingCall(callId, "declined");

        const error = yield* joinCallAsMember({ callId, auth: FABIA_AUTH }).pipe(Effect.flip);

        expect(error).toMatchObject({ _tag: "CallNotJoinableError", callId, reason: "ended" });
      },
      Effect.withConfigProvider(CallsConfigProvider),
      Effect.provide(CallRoutesTestLayer),
    ),
  );
});

describe("joinCallAsMember", () => {
  it.effect(
    "refuses a scheduled call sixteen minutes before it starts",
    Effect.fn(
      function* () {
        const callId = createId();

        yield* seedCall({
          callId,
          status: "scheduled",
          scheduledFor: new Date(Duration.toMillis(Duration.minutes(16))),
        });

        const error = yield* joinCallAsMember({ callId, auth: FABIA_AUTH }).pipe(Effect.flip);

        expect(error).toMatchObject({ _tag: "CallNotJoinableError", callId, reason: "tooEarly" });
      },
      Effect.withConfigProvider(CallsConfigProvider),
      Effect.provide(CallRoutesTestLayer),
    ),
  );

  it.effect(
    "starts a scheduled call fourteen minutes before it starts and mints a member grant",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const jobs = yield* BackgroundJobsTest;
        const notifications = yield* NotificationsTest;
        const posthog = yield* PosthogTest;

        const callId = createId();

        yield* seedCall({
          callId,
          status: "scheduled",
          scheduledFor: new Date(Duration.toMillis(Duration.minutes(14))),
        });

        const grant = yield* joinCallAsMember({ callId, auth: FABIA_AUTH });
        const call = yield* db.call.findUniqueOrThrow({ where: { id: callId } });
        const participant = yield* db.callParticipant.findUniqueOrThrow({
          where: { callId_identity: { callId, identity: `member:${FABIA_MEMBER_ID}` } },
        });

        expect(grant).toEqual({
          url: LIVEKIT_TEST_URL,
          token: "livekit-token",
          identity: `member:${FABIA_MEMBER_ID}`,
          participantId: participant.id,
          roomName: `call_${callId}`,
          roomDevice: false,
        });
        expect(call).toMatchObject({ status: "live", roomSid: "RM_test" });
        expect(yield* notifications.getScheduledNotifications).toEqual([
          expect.objectContaining({
            id: "call-started",
            payload: { callId, startedByMemberId: FABIA_MEMBER_ID },
            actorId: FABIA_MEMBER_ID,
          }),
        ]);
        expect(yield* jobs.getScheduledJobs).toEqual([
          expect.objectContaining({
            jobId: "end-call-at-cap",
            payload: { callId, startedAtMs: 0, phase: "warn" },
            options: expect.objectContaining({
              delay: Duration.toMillis(Duration.minutes(230)),
              deduplication: { id: `cap:${callId}:warn`, replace: true },
            }),
          }),
          expect.objectContaining({
            jobId: "listen-call",
            payload: { callId },
            idempotencyKey: `listen:${callId}:0`,
          }),
        ]);
        expect(yield* posthog.getCapturedEvents).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              event: "call_joined",
              properties: expect.objectContaining({ call_id: callId, participant_kind: "member" }),
            }),
          ]),
        );
      },
      Effect.withConfigProvider(CallsConfigProvider),
      Effect.provide(CallRoutesTestLayer),
    ),
  );

  it.effect(
    "leaves the call scheduled and announces nothing when the room cannot be created",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const jobs = yield* BackgroundJobsTest;
        const notifications = yield* NotificationsTest;

        const callId = createId();

        yield* seedCall({ callId, status: "scheduled" });

        const error = yield* joinCallAsMember({ callId, auth: FABIA_AUTH }).pipe(Effect.flip);

        expect(error).toMatchObject({ _tag: "LiveKitError", operation: "ensureRoom" });
        expect(yield* db.call.findUniqueOrThrow({ where: { id: callId } })).toMatchObject({
          status: "scheduled",
          startedAt: null,
        });
        expect(yield* notifications.getScheduledNotifications).toEqual([]);
        expect(yield* jobs.getScheduledJobs).toEqual([]);
      },
      Effect.withConfigProvider(CallsConfigProvider),
      Effect.provide(
        callRoutesTestLayer({
          liveKit: {
            ensureRoom: () =>
              Effect.fail(
                new LiveKitError({ operation: "ensureRoom", message: "unavailable", code: null }),
              ),
          },
        }),
      ),
    ),
  );

  it.effect(
    "dispatches a listener every time a member joins a live call",
    Effect.fn(
      function* () {
        const jobs = yield* BackgroundJobsTest;

        const callId = createId();

        yield* seedCall({ callId, status: "live", startedAt: new Date(0), presentMemberCount: 1 });
        yield* joinCallAsMember({ callId, auth: FABIA_AUTH });
        yield* TestClock.adjust(Duration.seconds(1));
        yield* joinCallAsMember({ callId, auth: FABIA_AUTH });

        expect(yield* jobs.getScheduledJobs).toEqual([
          expect.objectContaining({
            jobId: "listen-call",
            payload: { callId },
            idempotencyKey: `listen:${callId}:0`,
          }),
          expect.objectContaining({
            jobId: "listen-call",
            payload: { callId },
            idempotencyKey: `listen:${callId}:1000`,
          }),
        ]);
      },
      Effect.withConfigProvider(CallsConfigProvider),
      Effect.provide(CallRoutesTestLayer),
    ),
  );

  it.effect(
    "starts a room meeting without announcing it and marks the starter's device",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const notifications = yield* NotificationsTest;
        const posthog = yield* PosthogTest;

        const callId = createId();

        yield* seedCall({ callId, status: "scheduled" });
        yield* db.call.update({
          where: { id: callId },
          data: { origin: "room", createdById: FABIA_MEMBER_ID },
        });

        const grant = yield* joinCallAsMember({ callId, auth: FABIA_AUTH, roomDevice: true });
        const participant = yield* db.callParticipant.findUniqueOrThrow({
          where: { callId_identity: { callId, identity: `member:${FABIA_MEMBER_ID}` } },
        });

        expect(grant.roomDevice).toBe(true);
        expect(participant.roomDevice).toBe(true);
        expect(yield* db.call.findUniqueOrThrow({ where: { id: callId } })).toMatchObject({
          status: "live",
        });
        expect(yield* notifications.getScheduledNotifications).toEqual([]);
        expect(yield* posthog.getCapturedEvents).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              event: "call_started",
              properties: expect.objectContaining({ call_id: callId, origin: "room" }),
            }),
          ]),
        );
      },
      Effect.withConfigProvider(CallsConfigProvider),
      Effect.provide(CallRoutesTestLayer),
    ),
  );

  it.effect("keeps the starter's room device on every later join of the meeting", () => {
    const { minted, layer } = recordMints();

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const callId = createId();

      yield* seedLiveCall({ callId, origin: "room", createdById: FABIA_MEMBER_ID });

      const first = yield* joinCallAsMember({ callId, auth: FABIA_AUTH, roomDevice: true });
      const rejoin = yield* joinCallAsMember({ callId, auth: FABIA_AUTH });
      const [room, again] = yield* Ref.get(minted);
      const participant = yield* db.callParticipant.findUniqueOrThrow({
        where: { callId_identity: { callId, identity: `member:${FABIA_MEMBER_ID}` } },
      });

      expect([first.roomDevice, rejoin.roomDevice]).toEqual([true, true]);
      expect(room?.attributes).toMatchObject({ "reintersect.room": "1" });
      expect(again?.attributes).toMatchObject({ "reintersect.room": "1" });
      expect(participant.roomDevice).toBe(true);
    }).pipe(Effect.withConfigProvider(CallsConfigProvider), Effect.provide(layer));
  });

  it.effect("ignores a room device request on an ordinary call", () => {
    const { minted, layer } = recordMints();

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const callId = createId();

      yield* seedLiveCall({ callId, origin: "call", createdById: FABIA_MEMBER_ID });

      const grant = yield* joinCallAsMember({ callId, auth: FABIA_AUTH, roomDevice: true });
      const [token] = yield* Ref.get(minted);
      const participant = yield* db.callParticipant.findUniqueOrThrow({
        where: { callId_identity: { callId, identity: `member:${FABIA_MEMBER_ID}` } },
      });

      expect(grant.roomDevice).toBe(false);
      expect(token?.attributes).not.toHaveProperty(["reintersect.room"]);
      expect(participant.roomDevice).toBe(false);
    }).pipe(Effect.withConfigProvider(CallsConfigProvider), Effect.provide(layer));
  });

  it.effect("ignores a room device request from someone who did not start the meeting", () => {
    const { minted, layer } = recordMints();

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const callId = createId();

      yield* seedLiveCall({ callId, origin: "room", createdById: BRUNO_MEMBER_ID });

      const grant = yield* joinCallAsMember({ callId, auth: FABIA_AUTH, roomDevice: true });
      const [token] = yield* Ref.get(minted);
      const participant = yield* db.callParticipant.findUniqueOrThrow({
        where: { callId_identity: { callId, identity: `member:${FABIA_MEMBER_ID}` } },
      });

      expect(grant.roomDevice).toBe(false);
      expect(token?.attributes).not.toHaveProperty(["reintersect.room"]);
      expect(participant.roomDevice).toBe(false);
    }).pipe(Effect.withConfigProvider(CallsConfigProvider), Effect.provide(layer));
  });

  it.live(
    "settles the joiner's Join request on a circle call",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const callId = createId();
        const identity = `call:${callId}:join`;

        yield* seedCall({ callId, status: "live", startedAt: new Date(0) });
        yield* db.activityItem.create({
          data: {
            memberId: FABIA_MEMBER_ID,
            subjectKey: `call:${callId}`,
            subjectKind: "call",
            subjectId: callId,
            tier: "needsYou",
            reason: "callLive",
            reasonAt: new Date(0),
            lastEventAt: new Date(0),
            unread: true,
            hasOpenRequest: true,
            openRequests: [
              {
                identity,
                mode: "exact",
                reason: "callLive",
                tier: "needsYou",
                verb: "join",
                target: callId,
                actorId: BRUNO_MEMBER_ID,
                occurrenceKey: `call:${callId}:live:0`,
                key: null,
                occurredAt: 0,
              },
            ],
          },
        });

        yield* joinCallAsMember({ callId, auth: FABIA_AUTH });

        expect(
          yield* db.activityItem.findFirstOrThrow({
            where: { memberId: FABIA_MEMBER_ID, subjectId: callId },
            select: { hasOpenRequest: true, unread: true },
          }),
        ).toEqual({ hasOpenRequest: false, unread: false });
        expect(
          yield* db.activityRequestRecord.findUniqueOrThrow({
            where: {
              memberId_requestIdentity: { memberId: FABIA_MEMBER_ID, requestIdentity: identity },
            },
            select: { kind: true },
          }),
        ).toEqual({ kind: "settled" });
      },
      Effect.withConfigProvider(CallsConfigProvider),
      Effect.provide(CallRoutesTestLayer),
    ),
  );

  it.effect("mints a fifteen minute token", () => {
    const { minted, layer } = recordMints();

    return Effect.gen(function* () {
      const callId = createId();

      yield* seedCall({ callId, status: "live", startedAt: new Date(0), presentMemberCount: 1 });
      yield* joinCallAsMember({ callId, auth: FABIA_AUTH });

      expect(yield* Ref.get(minted)).toEqual([
        expect.objectContaining({ identity: `member:${FABIA_MEMBER_ID}`, ttlSeconds: 900 }),
      ]);
    }).pipe(Effect.withConfigProvider(CallsConfigProvider), Effect.provide(layer));
  });
});
