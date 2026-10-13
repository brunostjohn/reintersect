import type { ProductionJudgeRecord, ProductionJudgeScore } from "#evals/memory/production/schemas";
import { describe, expect, it } from "@effect/vitest";
import {
  allMissingScore,
  productionAgreement,
  productionConfusion,
} from "#evals/memory/production/agreement";
import { MEMORY_EVAL_ZERO_USAGE } from "#evals/memory/runs/usage";

const record = (
  windowId: string,
  score: ProductionJudgeScore | null,
  counts: { readonly referenceCount: number; readonly candidateCount: number },
): ProductionJudgeRecord => ({
  windowId,
  sourceKind: "coding_session",
  ...counts,
  judged: true,
  model: "judge",
  reasoning: "low",
  promptVersion: "v",
  verdicts: null,
  score,
  usage: MEMORY_EVAL_ZERO_USAGE,
  error: score === null ? "MemoryJudgeError" : null,
  writtenAt: "2026-10-12T00:00:00.000Z",
});

describe("productionConfusion", () => {
  it("counts empty and non-empty agreement between the two runs", () => {
    const confusion = productionConfusion([
      { referenceCount: 2, candidateCount: 1 },
      { referenceCount: 3, candidateCount: 0 },
      { referenceCount: 0, candidateCount: 1 },
      { referenceCount: 0, candidateCount: 0 },
      { referenceCount: 0, candidateCount: 0 },
    ]);

    expect(confusion).toStrictEqual({
      windows: 5,
      bothNonEmpty: 1,
      referenceOnly: 1,
      candidateOnly: 1,
      bothEmpty: 2,
      agreement: 3 / 5,
      referenceEmptyRate: 3 / 5,
      candidateEmptyRate: 3 / 5,
      nonEmptyRecall: 1 / 2,
      nonEmptyPrecision: 1 / 2,
    });
  });
});

describe("productionAgreement", () => {
  const judgedScore: ProductionJudgeScore = {
    requiredGold: 4,
    producedCount: 5,
    equivalent: 2,
    partial: 2,
    missing: 0,
    matchedProduced: 3,
    acceptableExtras: 1,
    noiseExtras: 1,
    wrongExtras: 0,
  };

  it("credits partial matches at half and counts acceptable extras as supported", () => {
    const agreement = productionAgreement([
      record("w1", judgedScore, { referenceCount: 4, candidateCount: 5 }),
    ]);

    expect(agreement.judgedRecall).toBe(3 / 4);
    expect(agreement.judgedPrecision).toBe(4 / 5);
    expect(agreement.recall).toBe(3 / 4);
  });

  it("keeps judge failures in the protected denominators so they lower the score", () => {
    const agreement = productionAgreement([
      record("w1", judgedScore, { referenceCount: 4, candidateCount: 5 }),
      record("w2", null, { referenceCount: 2, candidateCount: 3 }),
    ]);

    expect(agreement.judgeFailures).toBe(1);
    expect(agreement.recall).toBe(3 / 6);
    expect(agreement.precision).toBe(4 / 8);
    expect(agreement.judgedRecall).toBe(3 / 4);
  });

  it("scores a window the candidate left empty as every reference memory missing", () => {
    const agreement = productionAgreement([
      record("w1", allMissingScore(3), { referenceCount: 3, candidateCount: 0 }),
    ]);

    expect(agreement.recall).toBe(0);
    expect(agreement.precision).toBeNull();
    expect(agreement.missing).toBe(3);
  });
});
