import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import {
  harmonicMean,
  jaccard,
  labelAri,
  labelIndexes,
  mean,
  meanPairwiseAri,
  percentile,
  ratio,
} from "#evals/stories/metrics/partition";

describe("partition metrics", () => {
  it("numbers labels in first-seen order", () => {
    expect(labelIndexes(["b", "a", "b", "c"])).toEqual([0, 1, 0, 2]);
  });

  it("scores identical partitions 1 whatever the labels are called", () => {
    expect(labelAri(["x", "x", "y", "y", "z"], ["p", "p", "q", "q", "r"])).toBeCloseTo(1);
  });

  it("scores a partition that ignores the gold grouping at or below zero", () => {
    expect(labelAri(["a", "a", "b", "b"], ["x", "y", "x", "y"])).toBeLessThanOrEqual(0);
  });

  it("scores a near miss between zero and one", () => {
    const ari = labelAri(["a", "a", "a", "b", "b", "b"], ["x", "x", "y", "y", "y", "y"]);

    expect(ari).toBeGreaterThan(0);
    expect(ari).toBeLessThan(1);
  });

  it("averages pairwise agreement across seeds", () => {
    expect(
      meanPairwiseAri([
        ["a", "a", "b"],
        ["c", "c", "d"],
        ["e", "e", "f"],
      ]),
    ).toBeCloseTo(1);
    expect(meanPairwiseAri([["a", "b"]])).toBe(1);
  });

  it("computes jaccard, ratios and the F1 mean", () => {
    expect(jaccard(["u1", "u2", "u3"], ["u2", "u3", "u4"])).toBeCloseTo(0.5);
    expect(jaccard([], [])).toBe(0);
    expect(ratio(3, 4)).toEqual(Option.some(0.75));
    expect(ratio(3, 0)).toEqual(Option.none());
    expect(harmonicMean(1, 0.5)).toBeCloseTo(2 / 3);
    expect(harmonicMean(0, 0)).toBe(0);
  });

  it("keeps empty inputs visible instead of zero-filling them", () => {
    expect(mean([])).toEqual(Option.none());
    expect(mean([1, 2, 3])).toEqual(Option.some(2));
    expect(percentile([], 0.5)).toEqual(Option.none());
    expect(percentile([30, 10, 20, 40], 0.5)).toEqual(Option.some(20));
    expect(percentile([30, 10, 20, 40], 0.95)).toEqual(Option.some(40));
  });
});
