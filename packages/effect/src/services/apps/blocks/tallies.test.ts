import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import {
  computeTallies,
  recordedAnonymously,
  talliesMapOf,
  tallyLocationOf,
  tallyValuesOf,
} from "./tallies";

describe("tallyLocationOf", () => {
  it("restricts tallies to the innermost slot that holds the input and hides lost inputs", () => {
    expect(tallyLocationOf(Option.some([]))).toEqual({ restricted: false, slotId: null });
    expect(tallyLocationOf(Option.some([{ id: "outer" }, { id: "inner" }]))).toEqual({
      restricted: true,
      slotId: "inner",
    });
    expect(tallyLocationOf(Option.none())).toEqual({ restricted: true, slotId: null });
  });
});

describe("computeTallies", () => {
  const values = [
    { memberId: "fabia", value: ["yes"], updatedAt: 3 },
    { memberId: "austin", value: ["yes", "maybe"], updatedAt: 1 },
    { memberId: "bruno", value: ["no"], updatedAt: 2 },
  ];

  it("counts each value and lists voters in answer order", () => {
    expect(computeTallies(values, false)).toEqual([
      { value: "yes", count: 2, voters: ["austin", "fabia"] },
      { value: "maybe", count: 1, voters: ["austin"] },
      { value: "no", count: 1, voters: ["bruno"] },
    ]);
  });

  it("never records voters for anonymous inputs", () => {
    expect(computeTallies(values, true).every(({ voters }) => voters.length === 0)).toBe(true);
  });

  it("remembers that stored tallies were counted without voters", () => {
    expect(recordedAnonymously([{ count: 2, voters: [] }])).toBe(true);
    expect(recordedAnonymously([{ count: 1, voters: ["fabia"] }])).toBe(false);
    expect(recordedAnonymously([{ count: 0, voters: [] }])).toBe(false);
    expect(recordedAnonymously([])).toBe(false);
  });

  it("tallies selects, true toggles and nothing else", () => {
    expect(tallyValuesOf("lisbon")).toEqual(["lisbon"]);
    expect(tallyValuesOf(true)).toEqual(["true"]);
    expect(tallyValuesOf(false)).toEqual([]);
    expect(tallyValuesOf({ unexpected: true })).toEqual([]);
  });

  it("groups stored rows by input", () => {
    expect(
      talliesMapOf([
        { input: "i:vote", value: "yes", count: 2 },
        { input: "i:vote", value: "no", count: 1 },
        { input: "i:venue", value: "lisbon", count: 4 },
      ]),
    ).toEqual({ "i:vote": { yes: 2, no: 1 }, "i:venue": { lisbon: 4 } });
  });
});
