import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { NotificationKeys } from "@reintersect/effect/schema";
import { CircleChatFlag } from "@reintersect/zero/mutations";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer, TestClock } from "effect";
import { cancelActivityRequest } from "#activity/cancelRequests";
import { recordNotificationSignals } from "#activity/notificationSignals";
import { resolveMemberActivityRequest } from "#activity/resolveRequest";
import {
  callRecapSendSignals,
  callRingingSignals,
  callStartedSignals,
  callSummaryReadySignals,
  meetingVoicesUnlabeledSignals,
} from "./calls";

const STARTED_AT = new Date("2026-10-20T09:00:00.000Z");

const FlagOn = Layer.succeed(
  CircleChatFlag,
  CircleChatFlag.of({ isEnabled: () => Effect.succeed(true) }),
);

const withDbs = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(Effect.provide(Layer.merge(createAllDbsLayer({ seed: true }), FlagOn)));

const pairCall = Effect.flatMap(PrismaService, (db) =>
  db.call.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      createdById: FABIA_MEMBER_ID,
      dmMemberAId: [FABIA_MEMBER_ID, BRUNO_MEMBER_ID].sort()[0],
      dmMemberBId: [FABIA_MEMBER_ID, BRUNO_MEMBER_ID].sort()[1],
      shareToken: createId(),
      roomName: createId(),
      startedAt: STARTED_AT,
    },
    select: { id: true },
  }),
);

const brunosDmRow = Effect.flatMap(PrismaService, (db) =>
  db.activityItem.findUniqueOrThrow({
    where: {
      memberId_subjectKey: { memberId: BRUNO_MEMBER_ID, subjectKey: `dm:${FABIA_MEMBER_ID}` },
    },
    select: { hasOpenRequest: true, openRequests: true, unread: true },
  }),
);

describe("call signal builders", () => {
  it.effect(
    "rings on the caller's DM row with a join request that the call's end cancels",
    () =>
      withDbs(
        Effect.gen(function* () {
          const { id: callId } = yield* pairCall;
          const signals = yield* callRingingSignals({
            payload: { callId },
            context: {},
            memberIds: [BRUNO_MEMBER_ID],
          });

          yield* recordNotificationSignals(signals, [NotificationKeys.call(callId)]);
          const ringing = yield* brunosDmRow;

          yield* cancelActivityRequest(`call:${callId}:join`);

          expect(signals).toMatchObject([
            {
              kind: "call-ringing",
              subject: { kind: "dm", id: FABIA_MEMBER_ID },
              occurrenceKey: `call:${callId}:ringing`,
              audience: [{ request: { identity: `call:${callId}:join`, mode: "exact" } }],
            },
          ]);
          expect(ringing.hasOpenRequest).toBe(true);
          expect(yield* brunosDmRow).toMatchObject({ hasOpenRequest: false, openRequests: [] });
        }),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "keys a started call by its start time on the partner's DM",
    () =>
      withDbs(
        Effect.gen(function* () {
          const { id: callId } = yield* pairCall;
          const signals = yield* callStartedSignals({
            payload: { callId, startedByMemberId: FABIA_MEMBER_ID },
            context: {},
            memberIds: [BRUNO_MEMBER_ID],
          });

          expect(signals).toMatchObject([
            {
              kind: "call-started",
              subject: { kind: "dm", id: FABIA_MEMBER_ID },
              occurrenceKey: `call:${callId}:live:${STARTED_AT.getTime()}`,
              audience: [{ memberId: BRUNO_MEMBER_ID, tier: "needsYou" }],
            },
          ]);
        }),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "dates a recap to send and a ready summary by when they arrive, not when the call started",
    () =>
      withDbs(
        Effect.gen(function* () {
          const { id: callId } = yield* pairCall;
          const arrivedAt = STARTED_AT.getTime() + 2 * 3_600_000;
          const input = { payload: { callId }, context: {}, memberIds: [BRUNO_MEMBER_ID] };

          yield* TestClock.setTime(arrivedAt);

          const recap = yield* callRecapSendSignals(input);
          const summary = yield* callSummaryReadySignals(input);

          expect([...recap, ...summary]).toMatchObject([
            { kind: "call-recap-send", occurredAt: arrivedAt },
            { kind: "call-summary-ready", occurredAt: arrivedAt },
          ]);
        }),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "asks the organiser to label a meeting's voices on the call without a request",
    () =>
      withDbs(
        Effect.gen(function* () {
          const { id: callId } = yield* pairCall;
          const signals = yield* meetingVoicesUnlabeledSignals({
            payload: { callId },
            context: {},
            memberIds: [FABIA_MEMBER_ID],
          });

          expect(signals).toMatchObject([
            {
              kind: "meeting-voices-unlabeled",
              subject: { kind: "call", id: callId },
              audience: [
                {
                  memberId: FABIA_MEMBER_ID,
                  reason: "callSummary",
                  tier: "worthKnowing",
                  verb: "review",
                },
              ],
            },
          ]);
          expect(signals[0]?.audience[0]).not.toHaveProperty("request");
        }),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "settles the join on the DM row without reading the conversation when the member joins",
    () =>
      withDbs(
        Effect.gen(function* () {
          const { id: callId } = yield* pairCall;
          const signals = yield* callRingingSignals({
            payload: { callId },
            context: {},
            memberIds: [BRUNO_MEMBER_ID],
          });

          yield* recordNotificationSignals(signals);
          yield* resolveMemberActivityRequest({
            memberId: BRUNO_MEMBER_ID,
            subjects: [
              { kind: "call", id: callId },
              { kind: "dm", id: FABIA_MEMBER_ID },
            ],
            requestIdentity: `call:${callId}:join`,
            readsSubject: ({ kind }) => kind === "call",
          });

          expect(yield* brunosDmRow).toMatchObject({ hasOpenRequest: false, unread: true });
        }),
      ),
    { timeout: 60_000 },
  );
});
