import type { MemoryBenchComparedReport } from "#evals/memory/bench/compare";
import type { MemoryBenchScoreRow } from "#evals/memory/bench/report";
import { describe, expect, it } from "@effect/vitest";
import { compareMemoryBenchReports, renderMemoryBenchComparison } from "./compare";

interface RowFixture {
  readonly category: string;
  readonly hopHits?: number | null;
  readonly recall?: number | null;
  readonly score: number | null;
}

const row = ({
  category,
  hopHits = null,
  recall = null,
  score,
}: RowFixture): MemoryBenchScoreRow => ({
  category,
  questions: 10,
  scored: 10,
  scoreMean: score,
  f1Mean: null,
  bleu1Mean: null,
  retrievalRecallMean: recall,
  hopHitsMean: hopHits,
  contextCharsMean: null,
  retrievalLatency: { p50Ms: null, p95Ms: null },
  totalLatency: { p50Ms: null, p95Ms: null },
});

const report = (
  overall: number,
  categories: ReadonlyArray<RowFixture>,
  identity: Partial<MemoryBenchComparedReport> = {},
): MemoryBenchComparedReport => ({
  answerModels: ["openai/gpt-5.6-luna"],
  caseIds: ["locomo-conv-26", "locomo-conv-30", "locomo-conv-41"],
  cases: 3,
  judgeModels: ["openai/gpt-5.6-sol"],
  promptVersions: ["2026-09-17.1"],
  retrievalModes: ["hybrid"],
  routes: ["openrouter:openai/gpt-5.6-luna:low"],
  overall: row({ category: "overall", score: overall }),
  categories: categories.map(row),
  ...identity,
});

const compare = (baseline: MemoryBenchComparedReport, candidate: MemoryBenchComparedReport) =>
  compareMemoryBenchReports({
    baseline,
    baselineDir: "base",
    benchmark: "locomo",
    candidate,
    candidateDir: "cand",
  });

describe("compareMemoryBenchReports", () => {
  it("passes when the overall score rises and no category drops past the tolerance", () => {
    const comparison = compare(
      report(0.712, [
        { category: "single-hop", score: 0.705, recall: 0.72 },
        { category: "open-domain", score: 0.476 },
      ]),
      report(0.73, [
        { category: "single-hop", score: 0.69, recall: 0.75, hopHits: 1.2 },
        { category: "open-domain", score: 0.55 },
      ]),
    );

    expect(comparison.passed).toBe(true);
    expect(comparison.overall.deltaPoints).toBe(1.8);
    expect(
      comparison.categories.map(({ category, deltaPoints }) => [category, deltaPoints]),
    ).toStrictEqual([
      ["single-hop", -1.5],
      ["open-domain", 7.4],
    ]);
    expect(comparison.categories[0]?.candidateHopHits).toBe(1.2);
  });

  it("fails when a category drops more than two points even though the overall rose", () => {
    const comparison = compare(
      report(0.7, [{ category: "temporal", score: 0.84 }]),
      report(0.71, [{ category: "temporal", score: 0.81 }]),
    );

    expect(comparison.passed).toBe(false);
    expect(comparison.failures).toStrictEqual(["temporal dropped 3 points"]);
  });

  it("fails when the overall score does not rise", () => {
    const comparison = compare(
      report(0.7, [{ category: "temporal", score: 0.84 }]),
      report(0.7, [{ category: "temporal", score: 0.84 }]),
    );

    expect(comparison.passed).toBe(false);
    expect(comparison.failures).toStrictEqual(["the overall score did not rise"]);
  });

  it("ignores a category the baseline never scored", () => {
    const comparison = compare(
      report(0.7, [{ category: "temporal", score: 0.84 }]),
      report(0.72, [
        { category: "temporal", score: 0.85 },
        { category: "adversarial", score: 0.1 },
      ]),
    );

    expect(comparison.categories.map(({ category }) => category)).toStrictEqual(["temporal"]);
    expect(comparison.passed).toBe(true);
  });

  it("fails when the runs scored different case ids or a different number of cases", () => {
    const caseIds = compare(
      report(0.7, [{ category: "temporal", score: 0.84 }]),
      report(0.72, [{ category: "temporal", score: 0.85 }], {
        caseIds: ["locomo-conv-26", "locomo-conv-30", "locomo-conv-53"],
      }),
    );
    const cases = compare(
      report(0.7, [{ category: "temporal", score: 0.84 }]),
      report(0.72, [{ category: "temporal", score: 0.85 }], { cases: 2 }),
    );

    expect(caseIds.passed).toBe(false);
    expect(caseIds.failures).toStrictEqual([
      "the runs disagree on the scored case ids: locomo-conv-26, locomo-conv-30, locomo-conv-41 against locomo-conv-26, locomo-conv-30, locomo-conv-53",
    ]);
    expect(cases.failures).toStrictEqual([
      "the runs disagree on the scored case count: 3 against 2",
    ]);
  });

  it("fails when the runs disagree on a model, the retrieval mode, the prompt or the route", () => {
    const mismatches: ReadonlyArray<readonly [Partial<MemoryBenchComparedReport>, string]> = [
      [{ answerModels: ["openai/gpt-5.6-terra"] }, "answer model"],
      [{ judgeModels: ["anthropic/claude-sonnet-5"] }, "judge model"],
      [{ retrievalModes: ["keyword"] }, "retrieval mode"],
      [{ promptVersions: ["2026-01-01.1"] }, "prompt version"],
      [{ routes: ["subscription:AnthropicClaudeCode:claude-opus-5:low"] }, "extraction route"],
    ];

    expect(
      mismatches.map(([identity, field]) => [
        field,
        compare(
          report(0.7, [{ category: "temporal", score: 0.84 }]),
          report(0.72, [{ category: "temporal", score: 0.85 }], identity),
        ).failures.length,
      ]),
    ).toStrictEqual([
      ["answer model", 1],
      ["judge model", 1],
      ["retrieval mode", 1],
      ["prompt version", 1],
      ["extraction route", 1],
    ]);
  });

  it("carries both sides of every identity field", () => {
    const comparison = compare(
      report(0.7, [{ category: "temporal", score: 0.84 }]),
      report(0.72, [{ category: "temporal", score: 0.85 }], {
        judgeModels: ["openai/gpt-5.6-sol"],
      }),
    );

    expect(comparison.passed).toBe(true);
    expect(comparison.identity).toStrictEqual([
      {
        field: "scored case ids",
        baseline: ["locomo-conv-26", "locomo-conv-30", "locomo-conv-41"],
        candidate: ["locomo-conv-26", "locomo-conv-30", "locomo-conv-41"],
      },
      { field: "scored case count", baseline: ["3"], candidate: ["3"] },
      {
        field: "answer model",
        baseline: ["openai/gpt-5.6-luna"],
        candidate: ["openai/gpt-5.6-luna"],
      },
      { field: "judge model", baseline: ["openai/gpt-5.6-sol"], candidate: ["openai/gpt-5.6-sol"] },
      { field: "retrieval mode", baseline: ["hybrid"], candidate: ["hybrid"] },
      { field: "prompt version", baseline: ["2026-09-17.1"], candidate: ["2026-09-17.1"] },
      {
        field: "extraction route",
        baseline: ["openrouter:openai/gpt-5.6-luna:low"],
        candidate: ["openrouter:openai/gpt-5.6-luna:low"],
      },
    ]);
  });

  it("renders one markdown row per category plus the overall row and the verdict", () => {
    const rendered = renderMemoryBenchComparison(
      compare(
        report(0.7, [{ category: "temporal", score: 0.84, recall: 0.7 }]),
        report(0.72, [{ category: "temporal", score: 0.85, recall: 0.72, hopHits: 0.5 }]),
      ),
    );

    expect(rendered).toContain("| temporal | 84.0 | 85.0 | 1.0 | 0.70 | 0.72 | 0.50 |");
    expect(rendered).toContain("| overall | 70.0 | 72.0 | 2.0 | - | - | - |");
    expect(rendered).toContain("verdict: passed");
  });
});
