import { DEFAULT_SCORER_WEIGHTS } from "@reintersect/chat-structuring/scorer";
import { describe, expect, it } from "vitest";
import { applyOverrides, weightDiff } from "#evals/structuring/assign/overrides";

describe("weight overrides", () => {
  it("sets only the named weights and reports the diff", () => {
    const tuned = applyOverrides(DEFAULT_SCORER_WEIGHTS, [
      { group: "new", feature: "bias", value: 1.5 },
      { group: "card", feature: "recency", value: 0.5 },
      { group: "card", feature: "notAFeature", value: 9 },
    ]);

    expect(tuned.new.bias).toBe(1.5);
    expect(tuned.card.recency).toBe(0.5);
    expect(tuned.card.simCard).toBe(DEFAULT_SCORER_WEIGHTS.card.simCard);
    expect(weightDiff(DEFAULT_SCORER_WEIGHTS, tuned)).toEqual([
      {
        group: "card",
        feature: "recency",
        before: DEFAULT_SCORER_WEIGHTS.card.recency,
        after: 0.5,
      },
      { group: "new", feature: "bias", before: DEFAULT_SCORER_WEIGHTS.new.bias, after: 1.5 },
    ]);
  });
});
