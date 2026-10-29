import { describe, expect, it } from "@effect/vitest";
import { Array, Option } from "effect";
import { scoreCalibration } from "#evals/stories/write/calibration";
import { FAITHFULNESS_CALIBRATION } from "#evals/stories/write/calibrationExamples";
import { FAITHFULNESS_VERDICTS, faithfulnessPrompt } from "#evals/stories/write/faithfulness";

describe("faithfulness calibration set", () => {
  it("holds 20 constructed examples with unique ids and cited evidence", () => {
    expect(FAITHFULNESS_CALIBRATION).toHaveLength(20);
    expect(Array.dedupe(Array.map(FAITHFULNESS_CALIBRATION, ({ id }) => id))).toHaveLength(20);
    expect(
      Array.every(FAITHFULNESS_CALIBRATION, ({ evidence }) =>
        Array.isNonEmptyReadonlyArray(evidence),
      ),
    ).toBe(true);
  });

  it("covers every verdict and both polarities, with more than a third not supported", () => {
    const counts = Array.map(
      FAITHFULNESS_VERDICTS,
      (verdict) =>
        Array.filter(FAITHFULNESS_CALIBRATION, ({ expected }) => expected === verdict).length,
    );

    expect(Array.every(counts, (count) => count >= 4)).toBe(true);
    expect(
      Array.filter(FAITHFULNESS_CALIBRATION, ({ expected }) => expected !== "supported").length,
    ).toBeGreaterThan(FAITHFULNESS_CALIBRATION.length / 3);
  });

  it("never shows the judge the expected verdict or the trap note", () => {
    const prompt = faithfulnessPrompt(
      Array.map(FAITHFULNESS_CALIBRATION, ({ id, sentence, evidence }) => ({
        id,
        text: sentence,
        evidence,
      })),
    );

    expect(prompt.user).not.toContain("expected");
    expect(prompt.user).not.toContain("trap");
    expect(prompt.user).not.toContain(FAITHFULNESS_CALIBRATION[0].trap);
  });
});

describe("scoreCalibration", () => {
  it("counts agreement, polarity and unjudged examples against the labels", () => {
    const [first, second, third, fourth] = FAITHFULNESS_CALIBRATION;
    const report = scoreCalibration([
      { example: first, verdict: Option.some(first.expected) },
      { example: second, verdict: Option.some("partial") },
      { example: third, verdict: Option.none() },
      { example: fourth, verdict: Option.some(fourth.expected) },
    ]);

    expect(report.examples).toBe(4);
    expect(report.agreement).toBeCloseTo(0.5);
    expect(report.unjudged).toBe(1);
    expect(Array.map(report.misses, ({ id }) => id)).toEqual([second.id, third.id]);
  });
});
