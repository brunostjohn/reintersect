import { describe, expect, it } from "@effect/vitest";
import { isOverlapMatch, overlapThreshold } from "./match.ts";

describe("overlapThreshold", () => {
  it("takes the stricter circle's overlap confidence", () => {
    expect(overlapThreshold("low", "high")).toBe(0.9);
    expect(overlapThreshold("high", "medium")).toBe(0.85);
    expect(overlapThreshold("high", "high")).toBe(0.8);
  });
});

describe("isOverlapMatch", () => {
  it("needs the same work at or above the threshold", () => {
    expect(isOverlapMatch({ relation: "same", confidence: 0.9 }, 0.9)).toBe(true);
    expect(isOverlapMatch({ relation: "same", confidence: 0.87 }, 0.9)).toBe(false);
    expect(isOverlapMatch({ relation: "related", confidence: 0.99 }, 0.8)).toBe(false);
  });
});
