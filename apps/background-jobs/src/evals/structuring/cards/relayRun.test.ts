import { describe, expect, it } from "@effect/vitest";
import { relayTotals } from "./relayRun";

describe("relayTotals", () => {
  it("counts exact cases and relays from the cases, not the answers", () => {
    expect(
      relayTotals([
        {
          id: "relay-sent",
          expected: [{ wait: "x1", messageId: "m1" }],
          predicted: [],
          score: { hits: 0, misses: 1, wrong: 0 },
        },
        {
          id: "relay-chase",
          expected: [],
          predicted: [{ wait: "x1", messageId: "m2" }],
          score: { hits: 0, misses: 0, wrong: 1 },
        },
        { id: "relay-none", expected: [], predicted: [], score: { hits: 0, misses: 0, wrong: 0 } },
      ]),
    ).toStrictEqual({ cases: 3, expected: 1, hits: 0, misses: 1, wrong: 1, exact: 1 });
  });
});
