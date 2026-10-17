/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { CircleChatNudgeRow } from "@reintersect/zero";
import type { DecisionRunSource } from "./nudgeStack";
import { fixtureNudge } from "./machineFixtures";
import {
  AGREEMENT_HOLD_MS,
  agreementHeld,
  heldNudges,
  nextHeldAt,
  nudgeStack,
  writingDecisions,
} from "./nudgeStack";

const MINUTE = 60_000;

describe("nudgeStack", () => {
  const nudges = [fixtureNudge("pricing"), fixtureNudge("checklist"), fixtureNudge("sso")];

  it("shows the newest nudge first and counts the rest", () => {
    const stack = nudgeStack({ nudges, selected: null });

    expect(stack.current?.postId).toBe("pricing");
    expect(stack.others.map(({ postId }) => postId)).toStrictEqual(["checklist", "sso"]);
  });

  it("brings a picked nudge to the front and falls back when it leaves", () => {
    expect(nudgeStack({ nudges, selected: "sso" }).current?.postId).toBe("sso");
    expect(nudgeStack({ nudges, selected: "gone" }).current?.postId).toBe("pricing");
    expect(nudgeStack({ nudges: [], selected: null })).toStrictEqual({
      current: null,
      others: [],
    });
  });
});

describe("agreement hold", () => {
  const now = 100 * MINUTE;

  it("waits ten minutes after the agreement before nudging", () => {
    expect(AGREEMENT_HOLD_MS).toBe(10 * MINUTE);
    expect(agreementHeld({ agreedAt: now - 10 * MINUTE, now })).toBe(true);
    expect(agreementHeld({ agreedAt: now - 9 * MINUTE, now })).toBe(false);
  });

  it("keeps only held nudges and wakes up when the next one is held", () => {
    const nudges = [
      fixtureNudge("held", now - 30 * MINUTE),
      fixtureNudge("soon", now - 8 * MINUTE),
      fixtureNudge("later", now - 1 * MINUTE),
    ];

    expect(heldNudges({ nudges, now }).map(({ postId }) => postId)).toStrictEqual(["held"]);
    expect(nextHeldAt({ nudges, now })).toBe(now + 2 * MINUTE);
    expect(nextHeldAt({ nudges: [fixtureNudge("held", now - 30 * MINUTE)], now })).toBeNull();
  });
});

describe("writingDecisions", () => {
  it("accepts the agreed nudge query rows", () => {
    const accepts = (rows: ReadonlyArray<CircleChatNudgeRow>): ReadonlyArray<DecisionRunSource> =>
      rows;

    expect(accepts([])).toStrictEqual([]);
  });

  it("marks the conversations whose Decision is still being written", () => {
    const rows: ReadonlyArray<DecisionRunSource> = [
      { id: "composing", post: { latestDecisionRun: { status: "composing" } } },
      { id: "queued", post: { latestDecisionRun: { status: "queued" } } },
      { id: "failed", post: { latestDecisionRun: { status: "failed" } } },
      { id: "never", post: { latestDecisionRun: null } },
      { id: "unloaded" },
    ];

    expect([...writingDecisions(rows)]).toStrictEqual(["composing", "queued"]);
  });
});
