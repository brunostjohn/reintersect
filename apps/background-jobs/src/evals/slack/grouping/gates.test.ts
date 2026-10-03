import type { GroupingSummaryRow } from "#evals/slack/grouping/types";
import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import { checkGroupingGates, gateFailures, renderGateLines } from "#evals/slack/grouping/gates";

const STAGE = { p50: 1, p95: 2 };

const row = (overrides: Partial<GroupingSummaryRow>): GroupingSummaryRow => ({
  size: 905,
  pass: "initial",
  workspaces: 3,
  failures: 0,
  structuralFailures: 0,
  pairwisePrecision: 0.9,
  pairwiseRecall: 0.8,
  pairwiseF1: 0.85,
  ari: 0.84,
  placementCoverage: 1,
  inactivePrecision: 1,
  inactiveRecall: 0.2,
  foldPrecision: 0.9,
  foldRecall: 0.9,
  foldTargetAccuracy: 0.9,
  botFeedPrecision: 1,
  botFeedRecall: 0.95,
  archivedAccuracy: 1,
  flagRate: 0.1,
  flagPrecision: 0.5,
  wrongUnflaggedRate: 0.05,
  groups: 40,
  goldCircles: 42,
  sweepDays: 2.8,
  timingsMs: { map: STAGE, naming: STAGE, escalation: STAGE, assemble: STAGE, total: STAGE },
  costUsd: 0,
  costUnknown: 0,
  judge: null,
  ...overrides,
});

describe("grouping gates", () => {
  it("holds inactive precision and integrity in every mode, coverage where production runs and feeds under sample", () => {
    const sampled = checkGroupingGates({ reveal: "sample", summary: [row({})] });
    const exported = checkGroupingGates({ reveal: "export", summary: [row({})] });
    const hidden = checkGroupingGates({ reveal: "none", summary: [row({})] });

    expect(Array.map(sampled, ({ gate }) => gate)).toEqual([
      "structural failures",
      "placement coverage",
      "inactive precision",
      "bot feed recall",
      "bot feed precision",
    ]);
    expect(Array.map(exported, ({ gate }) => gate)).toEqual([
      "structural failures",
      "placement coverage",
      "inactive precision",
    ]);
    expect(Array.map(hidden, ({ gate }) => gate)).toEqual([
      "structural failures",
      "inactive precision",
    ]);
    expect(Array.every(sampled, ({ passed }) => passed)).toBe(true);
  });

  it("runs the none reveal as a diagnostic with no coverage or feed gate", () => {
    const uncovered = checkGroupingGates({
      reveal: "none",
      summary: [row({ placementCoverage: 0.9, botFeedRecall: 0.1 })],
    });
    const broken = checkGroupingGates({
      reveal: "none",
      summary: [row({ placementCoverage: 0.9, structuralFailures: 1, inactivePrecision: 0.98 })],
    });

    expect(gateFailures(uncovered)).toEqual([]);
    expect(gateFailures(broken)).toEqual([
      "905 initial: structural failures is 1, needs at most 0",
      "905 initial: inactive precision is 0.980, needs at least 1",
    ]);
    expect(renderGateLines(uncovered)[2]).toMatch(
      /^905\s+initial\s+0 ok\s+n\/a\s+1 ok\s+n\/a\s+n\/a$/,
    );
  });

  it("fails each gate just past its threshold and says why", () => {
    const checks = checkGroupingGates({
      reveal: "sample",
      summary: [
        row({ placementCoverage: 0.999, inactivePrecision: 0.98 }),
        row({
          pass: "probed",
          botFeedRecall: 0.799,
          botFeedPrecision: 0.99,
          structuralFailures: 1,
        }),
        row({ size: 2000, botFeedRecall: 0.8, botFeedPrecision: 0.989 }),
      ],
    });

    expect(gateFailures(checks)).toEqual([
      "905 initial: placement coverage is 0.999, needs at least 1",
      "905 initial: inactive precision is 0.980, needs at least 1",
      "905 probed: structural failures is 1, needs at most 0",
      "905 probed: bot feed recall is 0.799, needs at least 0.800",
      "2000 initial: bot feed precision is 0.989, needs at least 0.990",
    ]);
  });

  it("renders a verdict, one row per size and pass, and every failure", () => {
    const passing = renderGateLines(
      checkGroupingGates({ reveal: "export", summary: [row({ size: 120 })] }),
    );
    const failing = renderGateLines(
      checkGroupingGates({ reveal: "sample", summary: [row({ botFeedPrecision: 0.9 })] }),
    );

    expect(passing[0]).toBe("gates PASS (3 checks)");
    expect(passing[2]).toMatch(/^120\s+initial\s+0 ok\s+1 ok\s+1 ok\s+n\/a\s+n\/a$/);
    expect(failing[0]).toBe("gates FAIL (1 of 5 checks)");
    expect(failing[2]).toMatch(/0\.900 FAIL$/);
    expect(failing).toContain(
      "FAIL 905 initial: bot feed precision is 0.900, needs at least 0.990",
    );
  });
});
