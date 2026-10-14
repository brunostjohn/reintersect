import { describe, expect, it } from "vitest";
import { classificationScore } from "./classification.ts";
import { precisionRecall } from "./ratios.ts";

describe("precisionRecall", () => {
  it("returns zero instead of dividing by zero", () => {
    expect(precisionRecall({ truePositives: 0, predicted: 0, actual: 0 })).toEqual({
      precision: 0,
      recall: 0,
      f1: 0,
    });
  });

  it("computes the harmonic mean", () => {
    const score = precisionRecall({ truePositives: 2, predicted: 4, actual: 2 });

    expect(score.precision).toBe(0.5);
    expect(score.recall).toBe(1);
    expect(score.f1).toBeCloseTo(2 / 3, 10);
  });
});

type Label = "question" | "answer" | "smalltalk";

describe("classificationScore", () => {
  const gold = new Map<string, Label>([
    ["1", "question"],
    ["2", "question"],
    ["3", "answer"],
    ["4", "answer"],
    ["5", "smalltalk"],
  ]);
  const predicted = new Map<string, Label>([
    ["1", "question"],
    ["2", "answer"],
    ["3", "answer"],
    ["5", "smalltalk"],
  ]);

  it("scores each label, the confusion matrix and macro-F1 by hand", () => {
    const score = classificationScore({
      gold,
      predicted,
      labels: ["question", "answer", "smalltalk"],
    });

    expect(score.confusion).toEqual([
      [1, 1, 0],
      [0, 1, 0],
      [0, 0, 1],
    ]);
    expect(score.missing).toBe(1);
    expect(score.accuracy).toBeCloseTo(3 / 5, 10);
    expect(score.perLabel[0]).toMatchObject({
      label: "question",
      support: 2,
      precision: 1,
      recall: 0.5,
    });
    expect(score.perLabel[1]).toMatchObject({
      label: "answer",
      support: 2,
      precision: 0.5,
      recall: 0.5,
    });
    expect(score.perLabel[2]).toMatchObject({
      label: "smalltalk",
      support: 1,
      precision: 1,
      recall: 1,
    });
    expect(score.macroF1).toBeCloseTo((2 / 3 + 0.5 + 1) / 3, 10);
  });

  it("derives the label set when none is given", () => {
    const score = classificationScore({ gold, predicted });

    expect([...score.labels].sort()).toEqual(["answer", "question", "smalltalk"]);
  });
});
