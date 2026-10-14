import type { ActivityReasonEntry } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, PrismaService } from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Duration, Effect, HashSet, TestClock } from "effect";
import {
  CALL_LIVE_STALE_AFTER,
  CALL_SOON_STALE_AFTER,
  isStaleCallEntry,
  wakeDueSnoozes,
} from "#home/activitySweep";

const NOW = Date.UTC(2026, 9, 11, 12);

const entry = (overrides: Partial<ActivityReasonEntry>): ActivityReasonEntry => ({
  reason: "callLive",
  tier: "needsYou",
  actorId: null,
  at: NOW,
  sourceKey: "n-call",
  target: "call-1",
  verb: "join",
  ...overrides,
});

describe("isStaleCallEntry", () => {
  const ended = HashSet.fromIterable(["call-ended"]);

  it.each([
    { name: "a live call that is still running", value: entry({}), stale: false },
    { name: "a live call that ended", value: entry({ target: "call-ended" }), stale: true },
    {
      name: "a live call older than the cap",
      value: entry({ at: NOW - Duration.toMillis(CALL_LIVE_STALE_AFTER) }),
      stale: true,
    },
    {
      name: "a call starting soon that should have started",
      value: entry({ reason: "callSoon", at: NOW - Duration.toMillis(CALL_SOON_STALE_AFTER) }),
      stale: true,
    },
    {
      name: "a mention",
      value: entry({ reason: "mentioned", target: "call-ended" }),
      stale: false,
    },
  ])("$name: $stale", ({ value, stale }) => {
    expect(isStaleCallEntry({ entry: value, endedCallIds: ended, now: NOW })).toBe(stale);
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
