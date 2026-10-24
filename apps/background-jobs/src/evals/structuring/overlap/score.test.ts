import type { OverlapRunRow } from "#evals/structuring/overlap/artifact";
import type { OverlapPair, OverlapRelation } from "#evals/structuring/overlap/types";
import { describe, expect, it } from "@effect/vitest";
import { Array, Option } from "effect";
import { overlapReportOf } from "#evals/structuring/overlap/score";

const pair = (id: string, relation: OverlapRelation): OverlapPair => ({
  id,
  scriptId: "step-three-dropoff",
  source: "activation-funnel",
  candidate: "step3-flow",
  at: "s012",
  relation,
  note: id,
});

const EMPTY_ROW: Omit<OverlapRunRow, "pairId"> = {
  outcome: "judged",
  gate: null,
  relation: null,
  confidence: null,
  costUsd: null,
  latencyMs: null,
  failure: null,
};

const judged = (pairId: string, relation: OverlapRelation, confidence: number): OverlapRunRow => ({
  ...EMPTY_ROW,
  pairId,
  relation,
  confidence,
  costUsd: 0.001,
});

const PAIRS = [
  pair("same-1", "same"),
  pair("same-2", "same"),
  pair("same-3", "same"),
  pair("related", "related"),
  pair("different", "different"),
  pair("out-of-range", "different"),
  pair("private", "same"),
];

const ROWS: ReadonlyArray<OverlapRunRow> = [
  judged("same-1", "same", 0.95),
  judged("same-2", "same", 0.82),
  { ...EMPTY_ROW, pairId: "same-3", outcome: "failed", failure: "OpenRouter timed out" },
  judged("related", "same", 0.88),
  judged("different", "different", 0.9),
  judged("out-of-range", "same", 1.4),
  { ...EMPTY_ROW, pairId: "private", outcome: "gated", gate: "private" },
];

describe("overlapReportOf", () => {
  const report = overlapReportOf({ pairs: PAIRS, rows: ROWS });

  it("scores same at each level's overlap confidence, a failed judge as no match", () => {
    expect(
      Array.map(report.thresholds, ({ threshold, levels, confusion }) => ({
        threshold,
        levels,
        confusion,
      })),
    ).toEqual([
      { threshold: 0.8, levels: ["high"], confusion: { tp: 2, fp: 1, fn: 1, tn: 2 } },
      { threshold: 0.85, levels: ["medium"], confusion: { tp: 1, fp: 1, fn: 2, tn: 2 } },
      { threshold: 0.9, levels: ["low"], confusion: { tp: 1, fp: 0, fn: 2, tn: 3 } },
    ]);
  });

  it("keeps gated pairs out of the judge metrics and counts them at the gate", () => {
    expect(report.gate).toEqual({ gated: 1, gatedSame: 1 });
    expect(report.integrity).toMatchObject({
      pairs: 7,
      rows: 7,
      judged: 5,
      failed: 1,
      gated: 1,
      firstFailure: "OpenRouter timed out",
    });
    expect(report.integrity.costUsd).toBeCloseTo(0.005);
  });

  it("tabulates gold relations against judged relations", () => {
    const count = (gold: OverlapRelation, judgedRelation: OverlapRelation) =>
      Option.getOrElse(
        Option.map(
          Array.findFirst(
            report.relations,
            (entry) => entry.gold === gold && entry.judged === judgedRelation,
          ),
          ({ pairs }) => pairs,
        ),
        () => -1,
      );

    expect(count("same", "same")).toBe(2);
    expect(count("related", "same")).toBe(1);
    expect(count("different", "different")).toBe(1);
    expect(count("different", "same")).toBe(1);
    expect(count("same", "different")).toBe(0);
  });
});
