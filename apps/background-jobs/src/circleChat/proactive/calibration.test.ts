import type { ProactiveOutcome } from "@reintersect/database/generatedClient";
import type { ProactiveCase } from "@reintersect/effect/schema/circleChat";
import type { ScoredPost } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
} from "@reintersect/database";
import { sharedConversationIds } from "@reintersect/zero/mutations";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, HashSet, Option, Order } from "effect";
import { calibrate, loadCalibration, quietKinds, quietPeople } from "./calibration.ts";
import { hoursAgo, PROACTIVE_NOW, seedConversation, seedProactive } from "./testFixtures.ts";

const NOW = PROACTIVE_NOW;

const DAY_MS = 24 * 60 * 60_000;

interface PostFixture {
  readonly outcome: ProactiveOutcome;
  readonly daysAgo: number;
  readonly kind?: ProactiveCase;
  readonly mentioned?: ReadonlyArray<string>;
  readonly dismissedBy?: string;
}

const post = ({
  outcome,
  daysAgo,
  kind = "who_knows",
  mentioned = [],
  dismissedBy,
}: PostFixture): ScoredPost => ({
  kind,
  outcome,
  postedAtMs: NOW - daysAgo * DAY_MS,
  signalAtMs: NOW - daysAgo * DAY_MS + 60 * 60_000,
  mentionedMemberIds: mentioned,
  dismissedByMemberId: Option.fromNullable(dismissedBy),
});

const posts = (outcomes: ReadonlyArray<ProactiveOutcome>, kind: ProactiveCase = "who_knows") =>
  Array.map(outcomes, (outcome, index) => post({ outcome, daysAgo: index + 1, kind }));

const values = (set: HashSet.HashSet<string>) => Array.sort(HashSet.toValues(set), Order.string);

const run = (history: ReadonlyArray<ScoredPost>, recentDismissals7d = 0) =>
  calibrate({ configured: "high", history, recentDismissals7d, nowMs: NOW });

describe("calibrate", () => {
  it("keeps the configured level with no history", () => {
    const calibration = run([]);

    expect(calibration).toMatchObject({ effective: "high", steps: 0 });
    expect(values(calibration.quietKinds)).toEqual([]);
  });

  it("steps down once for four scored posts at 60% negative", () => {
    const history = [
      ...posts(["ignored", "dismissed", "ignored"], "triage"),
      post({ outcome: "acted", daysAgo: 0.5, kind: "triage" }),
    ];

    expect(run(history)).toMatchObject({ effective: "medium", steps: 1 });
    expect(run(Array.take(history, 3))).toMatchObject({ effective: "high", steps: 0 });
  });

  it("steps down twice for six scored posts at 80% negative", () => {
    const history = [
      ...Array.map(
        ["ignored", "ignored", "dismissed", "ignored", "ignored"] as const,
        (outcome, index) =>
          post({ outcome, daysAgo: index + 1, kind: index % 2 === 0 ? "triage" : "follow_up" }),
      ),
      post({ outcome: "replied", daysAgo: 0.5, kind: "triage" }),
    ];

    expect(run(history)).toMatchObject({ effective: "low", steps: 2 });
  });

  it("steps down for three dismissals in a week", () => {
    expect(run([], 3)).toMatchObject({ effective: "medium", steps: 1 });
    expect(run([], 2)).toMatchObject({ effective: "high", steps: 0 });
  });

  it("caps the back-off at two steps and never drops below mentions", () => {
    const history = posts(["ignored", "ignored", "ignored", "ignored", "ignored", "ignored"]);

    expect(run(history, 5)).toMatchObject({ effective: "low", steps: 2 });
    expect(
      calibrate({ configured: "low", history, recentDismissals7d: 5, nowMs: NOW }).effective,
    ).toBe("mentions");
    expect(
      calibrate({ configured: "mentions", history, recentDismissals7d: 5, nowMs: NOW }).effective,
    ).toBe("mentions");
  });

  it("never raises a level above the configured one", () => {
    const history = posts(["acted", "replied", "acted", "replied", "acted", "replied"]);

    expect(
      calibrate({ configured: "low", history, recentDismissals7d: 0, nowMs: NOW }).effective,
    ).toBe("low");
  });

  it("ignores scored posts older than fourteen days", () => {
    const history = Array.map(Array.range(15, 20), (daysAgo) =>
      post({ outcome: "ignored", daysAgo }),
    );

    expect(run(history)).toMatchObject({ effective: "high", steps: 0 });
  });
});

describe("quietKinds", () => {
  it("quiets a kind whose last three posts were all negative, for fourteen days", () => {
    const history = [
      post({ outcome: "acted", daysAgo: 10, kind: "who_knows" }),
      ...posts(["ignored", "dismissed", "ignored"], "who_knows"),
      ...posts(["replied", "ignored", "ignored"], "triage"),
      ...posts(["ignored", "ignored"], "stuck"),
      ...Array.map([16, 17, 18], (daysAgo) =>
        post({ outcome: "ignored", daysAgo, kind: "call_recall" }),
      ),
    ];

    expect(values(quietKinds({ history, nowMs: NOW }))).toEqual(["who_knows"]);
    expect(values(run(history).quietKinds)).toEqual(["who_knows"]);
  });
});

describe("quietPeople", () => {
  it("quiets someone who ignored two of their last three mentions in thirty days", () => {
    const history = [
      post({ outcome: "ignored", daysAgo: 2, mentioned: [AUSTIN_MEMBER_ID] }),
      post({ outcome: "acted", daysAgo: 4, mentioned: [AUSTIN_MEMBER_ID, BRUNO_MEMBER_ID] }),
      post({ outcome: "ignored", daysAgo: 6, mentioned: [AUSTIN_MEMBER_ID] }),
      post({ outcome: "replied", daysAgo: 1, mentioned: [BRUNO_MEMBER_ID] }),
      post({ outcome: "acted", daysAgo: 3, mentioned: [BRUNO_MEMBER_ID] }),
      post({ outcome: "ignored", daysAgo: 5, mentioned: [BRUNO_MEMBER_ID] }),
      post({ outcome: "ignored", daysAgo: 7, mentioned: [BRUNO_MEMBER_ID] }),
      post({ outcome: "ignored", daysAgo: 31, mentioned: [FABIA_MEMBER_ID] }),
      post({ outcome: "ignored", daysAgo: 32, mentioned: [FABIA_MEMBER_ID] }),
    ];

    expect(values(quietPeople({ history, nowMs: NOW }))).toEqual([AUSTIN_MEMBER_ID]);
  });

  it("quiets someone who dismissed a post that mentioned them, for fourteen days", () => {
    const history = [
      post({
        outcome: "dismissed",
        daysAgo: 3,
        mentioned: [FABIA_MEMBER_ID, AUSTIN_MEMBER_ID],
        dismissedBy: FABIA_MEMBER_ID,
      }),
      post({
        outcome: "dismissed",
        daysAgo: 20,
        mentioned: [BRUNO_MEMBER_ID],
        dismissedBy: BRUNO_MEMBER_ID,
      }),
    ];

    expect(values(quietPeople({ history, nowMs: NOW }))).toEqual([FABIA_MEMBER_ID]);
  });
});

describe("loadCalibration", () => {
  it.effect(
    "counts live dismissals before scoring and skips posts nobody has scored yet",
    () =>
      Effect.gen(function* () {
        yield* seedProactive({
          at: hoursAgo(40),
          dismissedAt: hoursAgo(39),
          dismissedByMemberId: AUSTIN_MEMBER_ID,
          mentionedMemberIds: [AUSTIN_MEMBER_ID],
        });
        yield* seedProactive({ at: hoursAgo(30), dismissedAt: hoursAgo(29) });
        yield* seedProactive({ at: hoursAgo(20), dismissedAt: hoursAgo(19) });
        yield* seedProactive({ at: hoursAgo(10), kind: "triage" });
        yield* seedProactive({
          at: hoursAgo(50),
          kind: "triage",
          outcome: "acted",
          scoredAt: hoursAgo(45),
        });

        const calibration = yield* loadCalibration({ teamId: ALL_HANDS_TEAM_ID, nowMs: NOW });

        expect(calibration.effectiveLevel("high")).toBe("low");
        expect(calibration.effectiveLevel("mentions")).toBe("mentions");
        expect(values(calibration.quietKinds)).toEqual(["who_knows"]);
        expect(values(calibration.quietPeople)).toEqual([AUSTIN_MEMBER_ID]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves dismissed overlap pointers out, while dismissed overlap openers still count",
    () =>
      Effect.gen(function* () {
        const source = yield* seedConversation(ALL_HANDS_TEAM_ID);

        yield* Effect.forEach([30, 20, 10], (hours) =>
          seedProactive({
            at: hoursAgo(hours + 1),
            postId: source,
            kind: "overlap",
            dismissedAt: hoursAgo(hours),
          }),
        );

        const pointersOnly = yield* loadCalibration({ teamId: ALL_HANDS_TEAM_ID, nowMs: NOW });

        expect(pointersOnly.effectiveLevel("high")).toBe("high");
        expect(values(pointersOnly.quietKinds)).toEqual([]);

        yield* Effect.forEach([28, 18, 8], (hours) =>
          Effect.flatMap(seedConversation(ALL_HANDS_TEAM_ID), (shared) =>
            seedProactive({
              at: hoursAgo(hours + 1),
              postId: shared,
              kind: "overlap",
              messageId: sharedConversationIds(shared).openerMessageId,
              dismissedAt: hoursAgo(hours),
            }),
          ),
        );

        const withOpeners = yield* loadCalibration({ teamId: ALL_HANDS_TEAM_ID, nowMs: NOW });

        expect(withOpeners.effectiveLevel("high")).toBe("medium");
        expect(values(withOpeners.quietKinds)).toEqual(["overlap"]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});
