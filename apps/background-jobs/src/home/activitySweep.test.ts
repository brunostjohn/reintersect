import type { ActivityOpenRequest, ActivityReasonEntry } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, PrismaService } from "@reintersect/database";
import { createAllDbsLayer, migratedActivityFields } from "@reintersect/zero/test";
import { Duration, Effect, HashSet, Option, TestClock } from "effect";
import {
  CALL_LIVE_STALE_AFTER,
  CALL_SOON_STALE_AFTER,
  expireStaleCallRequests,
  isStaleCallRequest,
  wakeDueSnoozes,
} from "#home/activitySweep";

const NOW = Date.UTC(2026, 9, 11, 12);

const request = (
  overrides: Partial<Pick<ActivityOpenRequest, "reason" | "occurredAt">>,
): Pick<ActivityOpenRequest, "reason" | "occurredAt"> => ({
  reason: "callLive",
  occurredAt: NOW,
  ...overrides,
});

describe("isStaleCallRequest", () => {
  const ended = HashSet.fromIterable(["call-ended"]);

  it.each([
    {
      name: "a live call that is still running",
      value: request({}),
      callId: "call-1",
      stale: false,
    },
    { name: "a live call that ended", value: request({}), callId: "call-ended", stale: true },
    {
      name: "a live call older than the cap",
      value: request({ occurredAt: NOW - Duration.toMillis(CALL_LIVE_STALE_AFTER) }),
      callId: "call-1",
      stale: true,
    },
    {
      name: "a call starting soon that should have started",
      value: request({
        reason: "callSoon",
        occurredAt: NOW - Duration.toMillis(CALL_SOON_STALE_AFTER),
      }),
      callId: "call-1",
      stale: true,
    },
    {
      name: "a mention",
      value: request({ reason: "mentioned" }),
      callId: "call-ended",
      stale: false,
    },
  ])("$name: $stale", ({ value, callId, stale }) => {
    expect(
      isStaleCallRequest({
        request: value,
        callId: Option.some(callId),
        endedCallIds: ended,
        now: NOW,
      }),
    ).toBe(stale);
  });
});

describe("wakeDueSnoozes", () => {
  it.effect(
    "wakes items whose snooze time has passed",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW);
        const seed = (snoozedUntil: Date) =>
          db.activityItem.create({
            data: {
              id: createId(),
              memberId: BRUNO_MEMBER_ID,
              subjectKey: `agentChat:${snoozedUntil.getTime()}`,
              subjectKind: "agentChat",
              subjectId: String(snoozedUntil.getTime()),
              tier: "needsYou",
              reason: "agentApproval",
              reasonAt: new Date(NOW - 60_000),
              lastEventAt: new Date(NOW - 60_000),
              state: "snoozed",
              unread: true,
              snoozedUntil,
              snoozedReason: "agentApproval",
            },
            select: { id: true },
          });
        const due = yield* seed(new Date(NOW - 1));
        const later = yield* seed(new Date(NOW + 60_000));

        expect(yield* wakeDueSnoozes).toBe(1);
        expect(yield* db.activityItem.findUniqueOrThrow({ where: { id: due.id } })).toMatchObject({
          state: "new",
          snoozedUntil: null,
          snoozedReason: null,
        });
        expect((yield* db.activityItem.findUniqueOrThrow({ where: { id: later.id } })).state).toBe(
          "snoozed",
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});

describe("expireStaleCallRequests", () => {
  it.effect(
    "cancels a join request on a call that has been live past the cap",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW);
        const startedAt = NOW - Duration.toMillis(CALL_LIVE_STALE_AFTER);
        const live: ActivityReasonEntry = {
          reason: "callLive",
          tier: "needsYou",
          actorId: null,
          at: startedAt,
          sourceKey: "n-live",
          target: null,
          verb: "join",
        };
        const { id } = yield* db.activityItem.create({
          data: {
            memberId: BRUNO_MEMBER_ID,
            subjectKey: "call:call-stale",
            subjectKind: "call",
            subjectId: "call-stale",
            tier: "needsYou",
            reason: "callLive",
            reasonAt: new Date(startedAt),
            lastEventAt: new Date(startedAt),
            urgency: 2,
            reasons: [live],
            sourceKeys: [live.sourceKey],
            ...migratedActivityFields({
              subject: { kind: "call", id: "call-stale" },
              reasons: [live],
            }),
          },
          select: { id: true },
        });

        expect(yield* expireStaleCallRequests).toBe(1);
        expect(
          yield* db.activityItem.findUniqueOrThrow({
            where: { id },
            select: { hasOpenRequest: true, openRequests: true },
          }),
        ).toMatchObject({ hasOpenRequest: false, openRequests: [] });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});
