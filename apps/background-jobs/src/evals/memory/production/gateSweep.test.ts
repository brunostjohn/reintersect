import type { ProductionGateObservation } from "#evals/memory/production/gateSweep";
import { describe, expect, it } from "@effect/vitest";
import { Array, Option } from "effect";
import {
  PRODUCTION_GATE_THRESHOLDS,
  productionGateMisses,
  productionGateRow,
  productionGateSweep,
  recommendedGateRow,
  weightedCallReduction,
  worthShippingGate,
} from "#evals/memory/production/gateSweep";

const atOrAbove = (probability: number, threshold: number) => probability >= threshold;

const observation = (
  windowId: string,
  probability: number,
  labelMemoryCount: number,
): ProductionGateObservation => ({ windowId, probability, labelMemoryCount });

const positives = Array.makeBy(20, (index) => observation(`p${index}`, 0.5 + index * 0.02, 1));

const negatives = Array.makeBy(10, (index) => observation(`n${index}`, index * 0.05, 0));

const observations = [...positives, ...negatives];

describe("productionGateRow", () => {
  it("reads recall on positives, skip rate on negatives and the overall call reduction", () => {
    const row = productionGateRow({ extracts: atOrAbove, observations, threshold: 0.5 });

    expect(row.recall).toBe(1);
    expect(row.negativeSkipRate).toBe(1);
    expect(row.callReduction).toBe(10 / 30);
    expect(row.missedPositives).toBe(0);
  });

  it("keeps an empty stratum's rate null rather than zero", () => {
    const row = productionGateRow({ extracts: atOrAbove, observations: positives, threshold: 0 });

    expect(row.negativeSkipRate).toBeNull();
  });
});

describe("recommendedGateRow", () => {
  it("picks the highest threshold whose recall stays at or above 0.95", () => {
    const sweep = productionGateSweep({ extracts: atOrAbove, observations });
    const recommended = recommendedGateRow(sweep);

    expect(Option.map(recommended, ({ threshold }) => threshold)).toStrictEqual(Option.some(0.52));
    expect(Option.map(recommended, ({ missedPositives }) => missedPositives)).toStrictEqual(
      Option.some(1),
    );
  });

  it("sweeps 101 thresholds from 0 to 1", () => {
    expect(PRODUCTION_GATE_THRESHOLDS).toHaveLength(101);
    expect(Array.head(PRODUCTION_GATE_THRESHOLDS)).toStrictEqual(Option.some(0));
    expect(Array.last(PRODUCTION_GATE_THRESHOLDS)).toStrictEqual(Option.some(1));
  });

  it("finds nothing when no threshold keeps recall at the floor", () => {
    const sweep = productionGateSweep({
      extracts: () => false,
      observations,
      thresholds: [0, 0.5],
    });

    expect(Option.isNone(recommendedGateRow(sweep))).toBe(true);
  });
});

describe("weightedCallReduction", () => {
  it("reweights the stratified sample to the natural share of positive windows", () => {
    const row = {
      threshold: 0.5,
      recall: 0.9,
      negativeSkipRate: 0.6,
      callReduction: 0.3,
      missedPositives: 2,
    };

    expect(weightedCallReduction({ naturalPositiveShare: 0.25, row })).toBeCloseTo(
      0.25 * 0.1 + 0.75 * 0.6,
    );
    expect(weightedCallReduction({ naturalPositiveShare: null, row })).toBeNull();
  });
});

describe("productionGateMisses", () => {
  it("lists the positive windows the gate would skip with their memory counts", () => {
    expect(
      productionGateMisses({ extracts: atOrAbove, observations, threshold: 0.53 }),
    ).toStrictEqual([
      { windowId: "p0", memoryCount: 1, probability: 0.5 },
      { windowId: "p1", memoryCount: 1, probability: 0.52 },
    ]);
  });
});

describe("worthShippingGate", () => {
  it("needs at least a 30 percent skip rate on label-negative windows", () => {
    const row = {
      threshold: 0.5,
      recall: 1,
      negativeSkipRate: 0.29,
      callReduction: 0.1,
      missedPositives: 0,
    };

    expect(worthShippingGate(row)).toBe(false);
    expect(worthShippingGate({ ...row, negativeSkipRate: 0.3 })).toBe(true);
  });
});
