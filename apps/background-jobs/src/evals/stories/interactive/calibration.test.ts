import { describe, expect, it } from "@effect/vitest";
import { Array, Option } from "effect";
import { adherencePrompt } from "#evals/stories/interactive/adherence";
import { ADHERENCE_CALIBRATION } from "#evals/stories/interactive/adherenceExamples";
import { scoreAdherenceCalibration } from "#evals/stories/interactive/calibration";
import { ADHERENCE_VERDICTS } from "#evals/stories/interactive/types";

describe("adherence calibration set", () => {
  it("holds 20 constructed examples with unique ids covering every verdict", () => {
    expect(ADHERENCE_CALIBRATION).toHaveLength(20);
    expect(Array.dedupe(Array.map(ADHERENCE_CALIBRATION, ({ id }) => id))).toHaveLength(20);

    for (const verdict of ADHERENCE_VERDICTS) {
      expect(
        Array.filter(ADHERENCE_CALIBRATION, ({ expected }) => expected === verdict).length,
      ).toBeGreaterThanOrEqual(4);
    }
  });

  it("never shows the judge the expected verdict or the trap note", () => {
    for (const example of ADHERENCE_CALIBRATION) {
      const prompt = adherencePrompt(example);

      expect(prompt.user).not.toContain(example.trap);
      expect(prompt.user).not.toContain("expected");
    }
  });

  it("scores agreement, followed-or-not agreement and unjudged answers", () => {
    const [first, second, third] = ADHERENCE_CALIBRATION;
    const report = scoreAdherenceCalibration([
      { example: first, verdict: Option.some(first.expected) },
      { example: second, verdict: Option.some("followed") },
      { example: third, verdict: Option.none() },
    ]);

    expect(report.examples).toBe(3);
    expect(report.agreement).toBeCloseTo(1 / 3, 5);
    expect(report.unjudged).toBe(1);
    expect(report.misses).toHaveLength(2);
  });
});
