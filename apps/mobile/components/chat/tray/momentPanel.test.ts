/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { MomentPeriod } from "./momentPanel";
import type { MomentReaction } from "./useTrayMomentReactions";
import { describePeople, panelRows, periodItems, periodLabel } from "./momentPanel";

const reaction = (
  id: string,
  emoji: string,
  timeMs: number,
  overrides: Partial<MomentReaction> = {},
): MomentReaction => ({
  id,
  emoji,
  timeMs,
  own: false,
  memberId: `member-${id}`,
  actorName: `Person ${id}`,
  user: null,
  ...overrides,
});

const PERIOD: MomentPeriod = { startMs: 12_000, endMs: 24_000, timeMs: 15_000, last: false };

describe("periodItems", () => {
  it("keeps reactions inside the period, including the end only for the last period", () => {
    const markers = [
      reaction("a", "👍", 12_000),
      reaction("b", "👍", 24_000),
      reaction("c", "👍", 5000),
    ];

    expect(periodItems(markers, PERIOD).map((item) => item.id)).toEqual(["a"]);
    expect(periodItems(markers, { ...PERIOD, last: true }).map((item) => item.id)).toEqual([
      "a",
      "b",
    ]);
  });
});

describe("periodLabel", () => {
  it("shows one time for a single reaction and the range for several", () => {
    expect(periodLabel([reaction("a", "👍", 15_000)], PERIOD)).toBe("0:15");
    expect(periodLabel([reaction("a", "👍", 15_000), reaction("b", "🎉", 16_000)], PERIOD)).toBe(
      "0:12–0:24",
    );
  });
});

describe("describePeople", () => {
  it("names one or two people and counts the rest", () => {
    expect(describePeople([reaction("a", "👍", 1)], 2)).toBe("Person a");
    expect(describePeople([reaction("a", "👍", 1), reaction("b", "👍", 1)], 2)).toBe(
      "Person a and Person b",
    );
    expect(
      describePeople([reaction("a", "👍", 1), reaction("b", "👍", 1), reaction("c", "👍", 1)], 2),
    ).toBe("Person a, Person b and 1 more");
  });

  it("ignores people whose names are still unknown", () => {
    expect(describePeople([reaction("a", "👍", 1, { actorName: undefined })], 2)).toBe("");
  });
});

describe("panelRows", () => {
  it("orders rows by count and toggles your own reaction at its own time", () => {
    const rows = panelRows(
      [
        reaction("a", "🎉", 13_000),
        reaction("b", "👍", 14_000),
        reaction("c", "👍", 16_000, { own: true }),
      ],
      PERIOD,
    );

    expect(rows.map((row) => [row.emoji, row.items.length, row.timeMs])).toEqual([
      ["👍", 2, 16_000],
      ["🎉", 1, 15_000],
    ]);
    expect(rows[0]?.summary).toBe("Person b and Person c");
    expect(rows[0]?.label).toBe("Remove your 👍 at 0:16. 2 reactions so far.");
    expect(rows[1]?.label).toBe("Add 🎉 at 0:15. 1 reaction so far.");
  });

  it("shows each person's face once and at most three faces", () => {
    const [row] = panelRows(
      [
        reaction("a", "👍", 13_000),
        reaction("a2", "👍", 14_000, { memberId: "member-a" }),
        reaction("b", "👍", 14_000),
        reaction("c", "👍", 14_000),
        reaction("d", "👍", 14_000),
      ],
      PERIOD,
    );

    expect(row?.avatars.map((item) => item.memberId)).toEqual(["member-a", "member-b", "member-c"]);
  });
});
