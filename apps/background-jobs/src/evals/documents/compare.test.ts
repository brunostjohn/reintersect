import type {
  DocumentsJudgeArtifact,
  DocumentsJudgeResponse,
  DocumentsRunArtifact,
  DocumentsRunFixture,
} from "#evals/documents/types";
import { HashMap } from "effect";
import { describe, expect, it } from "vitest";
import { compareDocumentsArtifacts } from "#evals/documents/compare";
import { renderDocumentsComparison } from "#evals/documents/render";

const usage = (inputTokens: number, outputTokens: number, costUsd: number) => ({
  calls: 1,
  costUsd,
  inputTokens,
  outputTokens,
  totalTokens: inputTokens + outputTokens,
  reasoningTokens: 0,
  cachedInputTokens: 0,
});

const fixture = (name: string, trapHits: ReadonlyArray<string> = []): DocumentsRunFixture => ({
  name,
  fixtureHash: `${name}-hash`,
  slice: "typical",
  mustMentionCount: 2,
  shortMustMentionCount: 1,
  mustNotClaimCount: 1,
  status: "completed",
  output: { summary: "Summary.", shortSummary: "Short.", topics: ["topic"] },
  attempts: 1,
  repairs: 0,
  usage: usage(1000, 200, 0.001),
  latencyMs: 900,
  error: null,
  checks: {
    summaryWords: 80,
    shortSummaryWords: 10,
    topics: 1,
    summaryLengthOk: true,
    shortSummaryLengthOk: true,
    topicsOk: true,
    lengthOk: true,
    trapHits,
    styleViolations: [],
  },
});

const run = (
  model: string,
  fixtures: ReadonlyArray<DocumentsRunFixture>,
): DocumentsRunArtifact => ({
  kind: "documents-summary-run",
  createdAt: "2026-09-26T00:00:00.000Z",
  directory: "fixtures",
  corpusHash: "corpus",
  promptVersion: "prompt",
  model,
  reasoning: null,
  maxOutputTokens: 4000,
  concurrency: 8,
  fixtures,
  summary: {
    selected: fixtures.length,
    completed: fixtures.length,
    invalid: 0,
    failed: 0,
    repairs: 0,
    usage: usage(2000, 400, 0.002),
    latency: { meanMs: 900, p95Ms: 900 },
  },
});

const verdict = (covered: boolean): DocumentsJudgeResponse => ({
  mustMention: [
    { index: 0, verdict: "covered" },
    { index: 1, verdict: covered ? "covered" : "missing" },
  ],
  shortMustMention: [{ index: 0, verdict: "covered" }],
  mustNotClaim: [{ index: 0, verdict: "absent" }],
  unsupportedClaims: [],
  support: "supported",
  shortSummaryUseful: true,
});

const judged = (base: DocumentsRunArtifact, covered: boolean): DocumentsJudgeArtifact => ({
  kind: "documents-summary-judge",
  createdAt: "2026-09-26T00:00:00.000Z",
  runPath: `${base.model}.json`,
  judge: { model: "judge/model", reasoning: null, promptVersion: "judge" },
  run: base,
  fixtures: base.fixtures.map((entry) => ({
    name: entry.name,
    status: "judged",
    verdict: verdict(covered),
    attempts: 1,
    usage: usage(3000, 300, 0.01),
    error: null,
  })),
  summary: { expected: 2, judged: 2, unjudged: 0, noOutput: 0, usage: usage(6000, 600, 0.02) },
});

const prices = HashMap.make(
  ["cheap/model", { prompt: 0.000_000_1, completion: 0.000_000_4 }],
  ["pricey/model", { prompt: 0.000_001, completion: 0.000_004 }],
);

describe("documents comparison", () => {
  it("orders by production cost and names the cheapest acceptable model", () => {
    const cheapButWeak = judged(run("cheap/model", [fixture("01-a"), fixture("02-b")]), false);
    const priceyAndGood = judged(run("pricey/model", [fixture("01-a"), fixture("02-b")]), true);

    const comparison = compareDocumentsArtifacts([priceyAndGood, cheapButWeak], prices);

    expect(comparison.comparable).toBe(true);
    expect(comparison.rows.map((row) => row.model)).toEqual(["cheap/model", "pricey/model"]);
    expect(comparison.rows[0]).toMatchObject({
      acceptable: false,
      quality: { coverage: 0.5, shortCoverage: 1, support: 1, judgedTrapClaims: 0 },
    });
    expect(comparison.rows[1]).toMatchObject({ acceptable: true, quality: { coverage: 1 } });
    expect(comparison.rows[0]?.catalogUsdPer1000).toBeCloseTo(0.18);
    expect(comparison.rows[1]?.providerUsdPer1000).toBeCloseTo(1);
    expect(comparison.cheapestAcceptable).toBe("pricey/model");
    expect(renderDocumentsComparison(comparison)).toContain("cheapest acceptable: pricey/model");
  });

  it("rejects a deterministic trap hit and leaves unjudged runs unaccepted", () => {
    const trapped = judged(
      run("cheap/model", [fixture("01-a", ["PINEAPPLE"]), fixture("02-b")]),
      true,
    );
    const unjudged = run("pricey/model", [fixture("01-a"), fixture("02-b")]);

    const comparison = compareDocumentsArtifacts([trapped, unjudged], prices);

    expect(comparison.comparable).toBe(false);
    expect(comparison.rows[0]).toMatchObject({ deterministicTrapHits: 1, acceptable: false });
    expect(comparison.rows[1]).toMatchObject({ quality: null, acceptable: null });
    expect(comparison.cheapestAcceptable).toBeNull();
  });
});
