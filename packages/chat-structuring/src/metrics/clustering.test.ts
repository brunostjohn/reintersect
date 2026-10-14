import { describe, expect, it } from "vitest";
import { maximumWeightMatching } from "./assignment.ts";
import {
  exactMatchScore,
  oneToOneScore,
  scoreClustering,
  shenFScore,
  smalltalkAsSingletons,
  variationOfInformationScore,
} from "./clustering.ts";

const labels = (entries: Record<string, string>) => new Map(Object.entries(entries));

const KUMMERFELD_FIXTURE = {
  gold: labels({ a: "g1", b: "g1", c: "g1", d: "g2", e: "g2", f: "g3" }),
  predicted: labels({ a: "p1", b: "p1", c: "p2", d: "p2", e: "p2", f: "p3" }),
};

describe("maximumWeightMatching", () => {
  it("finds the best one-to-one assignment", () => {
    expect(
      maximumWeightMatching([
        [2, 1],
        [0, 2],
      ]),
    ).toBe(4);
    expect(
      maximumWeightMatching([
        [3, 2],
        [3, 0],
      ]),
    ).toBe(5);
  });

  it("handles rectangular and empty matrices", () => {
    expect(
      maximumWeightMatching([
        [1, 2],
        [3, 4],
        [5, 6],
      ]),
    ).toBe(9);
    expect(maximumWeightMatching([[7, 1, 9]])).toBe(9);
    expect(maximumWeightMatching([])).toBe(0);
  });
});

describe("clustering metrics against the Kummerfeld definitions", () => {
  it("matches conversation-eval.py on the six-message fixture", () => {
    expect(variationOfInformationScore(KUMMERFELD_FIXTURE)).toBeCloseTo(64.4755, 3);
    expect(shenFScore(KUMMERFELD_FIXTURE)).toBeCloseTo(83.3333, 3);
    expect(oneToOneScore(KUMMERFELD_FIXTURE)).toBeCloseTo(83.3333, 3);
    expect(exactMatchScore({ ...KUMMERFELD_FIXTURE, singletons: "exclude" })).toEqual({
      matched: 0,
      gold: 2,
      predicted: 2,
      precision: 0,
      recall: 0,
      f1: 0,
    });
  });

  it("counts singletons only when asked", () => {
    const score = exactMatchScore({ ...KUMMERFELD_FIXTURE, singletons: "include" });

    expect(score.matched).toBe(1);
    expect(score.precision).toBeCloseTo(33.3333, 3);
    expect(score.recall).toBeCloseTo(33.3333, 3);
    expect(score.f1).toBeCloseTo(33.3333, 3);
  });

  it("scores a five-message split by hand", () => {
    const pair = {
      gold: labels({ a: "x", b: "x", c: "x", d: "y", e: "y" }),
      predicted: labels({ a: "1", b: "1", c: "2", d: "2", e: "2" }),
    };

    expect(variationOfInformationScore(pair)).toBeCloseTo(52.5414, 3);
    expect(shenFScore(pair)).toBeCloseTo(80, 6);
    expect(oneToOneScore(pair)).toBeCloseTo(80, 6);
  });

  it("gives a perfect score to identical partitions with different names", () => {
    const pair = {
      gold: labels({ a: "x", b: "x", c: "y", d: "z", e: "z" }),
      predicted: labels({ a: "9", b: "9", c: "8", d: "7", e: "7" }),
    };
    const score = scoreClustering(pair);

    expect(score.variationOfInformation).toBeCloseTo(100, 6);
    expect(score.oneToOne).toBeCloseTo(100, 6);
    expect(score.shenF).toBeCloseTo(100, 6);
    expect(score.exactMatch.f1).toBeCloseTo(100, 6);
    expect(score.exactMatchWithSingletons.f1).toBeCloseTo(100, 6);
  });
});

describe("unfiled and small talk", () => {
  it("treats a message missing from the prediction as its own cluster", () => {
    const pair = {
      gold: labels({ a: "x", b: "x" }),
      predicted: labels({ a: "x" }),
    };

    expect(oneToOneScore(pair)).toBeCloseTo(50, 6);
    expect(exactMatchScore({ ...pair, singletons: "include" }).matched).toBe(0);
  });

  it("scores small talk as singleton clusters", () => {
    const singletons = smalltalkAsSingletons(labels({ a: "smalltalk", b: "smalltalk", c: "x" }));

    expect(singletons.get("a")).toBe("smalltalk:a");
    expect(singletons.get("b")).toBe("smalltalk:b");
    expect(singletons.get("c")).toBe("x");
  });
});
