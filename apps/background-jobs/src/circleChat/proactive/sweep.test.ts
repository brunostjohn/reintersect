import type { CircleAgentLevel } from "@reintersect/effect/schema";
import type { ProactiveTaskOutcome } from "./budgets.ts";
import type { ProactiveCandidate } from "./candidate.ts";
import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, PrismaService } from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Duration, Effect, Layer, Ref, TestClock } from "effect";
import {
  CircleChatPeriodicSchedulingTest,
  CircleChatSchedulingRecorder,
} from "#circleChat/periodicScheduling";
import { MemoryFeatureGateOverride } from "#memory/flag";
import { seedChat, seedCircle } from "./detectFixtures.ts";
import { proactiveCandidateKey } from "./detectionLog.ts";
import { PROACTIVE_SWEEP_RETRY, sweepProactiveCandidates } from "./sweep.ts";
import { hoursAgo, PROACTIVE_NOW } from "./testFixtures.ts";

const NOW = PROACTIVE_NOW;

const minutesAgo = (minutes: number) => new Date(NOW - minutes * 60_000);

const HOUR_BUCKET = Math.floor(NOW / Duration.toMillis(PROACTIVE_SWEEP_RETRY));

const testLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  CircleChatPeriodicSchedulingTest,
);

interface StuckFixture {
  readonly teamId: string;
  readonly agreedHoursAgo: number;
}

const stuckIn = Effect.fn("test.sweep.stuck")(function* ({ teamId, agreedHoursAgo }: StuckFixture) {
  const db = yield* PrismaService;

  const { postId } = yield* seedChat({
    teamId,
    title: "Ship the pricing page Friday",
    lines: [{ authorId: BRUNO_MEMBER_ID, text: "Ship it Friday", at: hoursAgo(30) }],
  });

  yield* db.conversationCard.update({
    where: { id: postId },
    data: { phase: "agreed", agreedAt: hoursAgo(agreedHoursAgo) },
  });

  return { _tag: "stuck", postId } satisfies ProactiveCandidate;
});

interface QuestionFixture {
  readonly teamId: string;
  readonly askedAt: Date;
}

const questionIn = Effect.fn("test.sweep.question")(function* ({
  teamId,
  askedAt,
}: QuestionFixture) {
  const db = yield* PrismaService;

  const { postId, messageIds } = yield* seedChat({
    teamId,
    title: "SSO doc",
    lines: [{ authorId: BRUNO_MEMBER_ID, text: "Who owns the SSO doc?", at: askedAt }],
  });
  const messageId = Array.headNonEmpty(messageIds);

  yield* db.conversationCard.update({
    where: { id: postId },
    data: { openQuestions: [{ messageId, askedBy: BRUNO_MEMBER_ID, addressedTo: [] }] },
  });

  return { _tag: "unanswered", postId, messageId } satisfies ProactiveCandidate;
});

interface LookFixture {
  readonly teamId: string;
  readonly candidate: ProactiveCandidate;
  readonly verdict: ProactiveTaskOutcome;
  readonly at: Date;
}

const seedLook = Effect.fn("test.sweep.look")(function* ({
  teamId,
  candidate,
  verdict,
  at,
}: LookFixture) {
  const db = yield* PrismaService;

  yield* db.circleTaskLog.create({
    data: {
      teamId,
      task: "ambient",
      role: "primary",
      pass: "sweep",
      requestKey: proactiveCandidateKey(candidate, NOW),
      provider: "rules",
      pipeline: "proactive",
      promptName: "proactive_detection",
      promptVersion: "test",
      rulesVersion: "test",
      contractVersion: "test",
      privacy: false,
      output: { verdict, reason: verdict, scene: null },
      outcome: "logged",
      createdAt: at,
    },
  });
});

const circleAt = (agentLevel: CircleAgentLevel) => seedCircle({ visibility: "public", agentLevel });

describe("sweepProactiveCandidates", () => {
  it.effect(
    "hands stuck loops to Medium and up after the level's nudge, and questions after its delay",
    () =>
      Effect.gen(function* () {
        const recorder = yield* CircleChatSchedulingRecorder;

        yield* TestClock.setTime(NOW);

        const low = yield* circleAt("low");
        const medium = yield* circleAt("medium");
        const high = yield* circleAt("high");
        const due = [
          { teamId: high, candidate: yield* stuckIn({ teamId: high, agreedHoursAgo: 36 }) },
          { teamId: medium, candidate: yield* stuckIn({ teamId: medium, agreedHoursAgo: 60 }) },
          { teamId: high, candidate: yield* questionIn({ teamId: high, askedAt: minutesAgo(20) }) },
          { teamId: low, candidate: yield* questionIn({ teamId: low, askedAt: hoursAgo(3) }) },
        ];

        yield* stuckIn({ teamId: medium, agreedHoursAgo: 36 });
        yield* stuckIn({ teamId: low, agreedHoursAgo: 80 });
        yield* questionIn({ teamId: medium, askedAt: minutesAgo(20) });
        yield* questionIn({ teamId: low, askedAt: minutesAgo(60) });
        yield* questionIn({ teamId: high, askedAt: minutesAgo(5) });

        expect(yield* sweepProactiveCandidates(NOW)).toBe(due.length);
        expect(yield* Ref.get(recorder)).toEqual(
          expect.arrayContaining(
            Array.map(due, ({ teamId, candidate }) => ({
              job: "proactiveCheck",
              teamId,
              requestKey: `${proactiveCandidateKey(candidate, NOW)}-${HOUR_BUCKET}`,
              candidate,
            })),
          ),
        );
        expect(yield* Ref.get(recorder)).toHaveLength(due.length);
      }).pipe(Effect.locally(MemoryFeatureGateOverride, true), Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "skips a candidate it already looked at, and retries one held by budget after an hour",
    () =>
      Effect.gen(function* () {
        const recorder = yield* CircleChatSchedulingRecorder;

        yield* TestClock.setTime(NOW);

        const high = yield* circleAt("high");
        const looked = yield* questionIn({ teamId: high, askedAt: minutesAgo(40) });
        const heldEarlier = yield* questionIn({ teamId: high, askedAt: minutesAgo(180) });
        const heldJustNow = yield* questionIn({ teamId: high, askedAt: minutesAgo(50) });

        yield* seedLook({ teamId: high, candidate: looked, verdict: "below", at: hoursAgo(3) });
        yield* seedLook({
          teamId: high,
          candidate: heldEarlier,
          verdict: "budget",
          at: hoursAgo(2),
        });
        yield* seedLook({
          teamId: high,
          candidate: heldJustNow,
          verdict: "voice",
          at: minutesAgo(10),
        });

        expect(yield* sweepProactiveCandidates(NOW)).toBe(1);
        expect(yield* Ref.get(recorder)).toEqual([
          expect.objectContaining({ job: "proactiveCheck", candidate: heldEarlier }),
        ]);
      }).pipe(Effect.locally(MemoryFeatureGateOverride, true), Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
