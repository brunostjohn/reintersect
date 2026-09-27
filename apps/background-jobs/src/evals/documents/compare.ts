import type { OpenRouterModel } from "#evals/documents/catalog";
import type {
  DocumentsArtifact,
  DocumentsJudgeFixture,
  DocumentsRunArtifact,
} from "#evals/documents/types";
import { Array, HashMap, Option, Order, pipe } from "effect";
import { ESTIMATED_INPUT_TOKENS_PER_DOCUMENT, perDocumentCostUsd } from "#evals/documents/catalog";
import { mean, sumOf } from "#evals/memory/runs/latency";

export const DOCUMENTS_ACCEPTANCE = {
  minCoverage: 0.8,
  minShortCoverage: 0.75,
  minSupport: 0.9,
  minLengthPass: 0.85,
  maxStyleFixtures: 1,
} as const;

const VERDICT_CREDIT = { covered: 1, partial: 0.5, missing: 0 } as const;

const SUPPORT_CREDIT = { supported: 1, minor: 0.5, unsupported: 0 } as const;

type Pricing = OpenRouterModel["pricing"];

const ratio = (numerator: number, denominator: number) =>
  denominator === 0 ? null : numerator / denominator;

const runOf = (artifact: DocumentsArtifact): DocumentsRunArtifact =>
  artifact.kind === "documents-summary-run" ? artifact : artifact.run;

const judgedQuality = (run: DocumentsRunArtifact, judged: ReadonlyArray<DocumentsJudgeFixture>) => {
  const verdicts = Array.filterMap(judged, (entry) => Option.fromNullable(entry.verdict));
  const credit = (
    read: (
      verdict: (typeof verdicts)[number],
    ) => ReadonlyArray<{ readonly verdict: keyof typeof VERDICT_CREDIT }>,
  ) => sumOf(verdicts, (verdict) => sumOf(read(verdict), (entry) => VERDICT_CREDIT[entry.verdict]));

  return {
    coverage: ratio(
      credit((verdict) => verdict.mustMention),
      sumOf(run.fixtures, (fixture) => fixture.mustMentionCount),
    ),
    shortCoverage: ratio(
      credit((verdict) => verdict.shortMustMention),
      sumOf(run.fixtures, (fixture) => fixture.shortMustMentionCount),
    ),
    support: ratio(
      sumOf(verdicts, (verdict) => SUPPORT_CREDIT[verdict.support]),
      run.fixtures.length,
    ),
    shortUseful: ratio(
      Array.filter(verdicts, (verdict) => verdict.shortSummaryUseful).length,
      run.fixtures.length,
    ),
    judgedTrapClaims: sumOf(
      verdicts,
      (verdict) =>
        Array.filter(verdict.mustNotClaim, (entry) => entry.verdict === "claimed").length,
    ),
    unsupportedClaims: sumOf(verdicts, (verdict) => verdict.unsupportedClaims.length),
    unjudged: Array.filter(judged, (entry) => entry.status === "unjudged").length,
  };
};

export const documentsComparisonRow = (
  artifact: DocumentsArtifact,
  prices: HashMap.HashMap<string, Pricing>,
) => {
  const run = runOf(artifact);
  const completed = Array.filter(run.fixtures, (fixture) => fixture.status === "completed");
  const checks = Array.filterMap(run.fixtures, (fixture) => Option.fromNullable(fixture.checks));
  const meanOf = (read: (fixture: (typeof completed)[number]) => number | null) =>
    mean(Array.filterMap(completed, (fixture) => Option.fromNullable(read(fixture))));
  const meanInputTokens = meanOf((fixture) => fixture.usage.inputTokens);
  const meanOutputTokens = meanOf((fixture) => fixture.usage.outputTokens);
  const meanProviderCost = meanOf((fixture) => fixture.usage.costUsd);
  const pricing = HashMap.get(prices, run.model);
  const per1000 = (input: number | null) =>
    pipe(
      pricing,
      Option.filter(() => input !== null && meanOutputTokens !== null),
      Option.map(
        (price) =>
          1000 * perDocumentCostUsd(price, { input: input ?? 0, output: meanOutputTokens ?? 0 }),
      ),
      Option.getOrNull,
    );
  const quality =
    artifact.kind === "documents-summary-judge" ? judgedQuality(run, artifact.fixtures) : null;
  const deterministicTrapHits = sumOf(checks, (check) => check.trapHits.length);
  const styleFixtures = Array.filter(checks, (check) => check.styleViolations.length > 0).length;
  const lengthPass = ratio(
    Array.filter(checks, (check) => check.lengthOk).length,
    run.fixtures.length,
  );
  const unusable = run.summary.invalid + run.summary.failed;

  return {
    model: run.model,
    reasoning: run.reasoning,
    promptVersion: run.promptVersion,
    corpusHash: run.corpusHash,
    judgeModel: artifact.kind === "documents-summary-judge" ? artifact.judge.model : null,
    fixtures: run.summary.selected,
    completed: run.summary.completed,
    invalid: run.summary.invalid,
    failed: run.summary.failed,
    repairs: run.summary.repairs,
    lengthPass,
    deterministicTrapHits,
    styleFixtures,
    quality,
    meanInputTokens,
    meanOutputTokens,
    meanReasoningTokens: meanOf((fixture) => fixture.usage.reasoningTokens),
    providerUsdPer1000: meanProviderCost === null ? null : meanProviderCost * 1000,
    catalogUsdPer1000: per1000(meanInputTokens),
    productionUsdPer1000: per1000(ESTIMATED_INPUT_TOKENS_PER_DOCUMENT),
    latency: run.summary.latency,
    acceptable:
      quality === null
        ? null
        : unusable === 0 &&
          quality.unjudged === 0 &&
          deterministicTrapHits === 0 &&
          quality.judgedTrapClaims === 0 &&
          (quality.coverage ?? 0) >= DOCUMENTS_ACCEPTANCE.minCoverage &&
          (quality.shortCoverage ?? 0) >= DOCUMENTS_ACCEPTANCE.minShortCoverage &&
          (quality.support ?? 0) >= DOCUMENTS_ACCEPTANCE.minSupport &&
          (lengthPass ?? 0) >= DOCUMENTS_ACCEPTANCE.minLengthPass &&
          styleFixtures <= DOCUMENTS_ACCEPTANCE.maxStyleFixtures,
  };
};

export type DocumentsComparisonRow = ReturnType<typeof documentsComparisonRow>;

const rowCost = (row: DocumentsComparisonRow) =>
  row.productionUsdPer1000 ?? row.providerUsdPer1000 ?? Number.POSITIVE_INFINITY;

export const compareDocumentsArtifacts = (
  artifacts: ReadonlyArray<DocumentsArtifact>,
  prices: HashMap.HashMap<string, Pricing>,
) => {
  const rows = pipe(
    artifacts,
    Array.map((artifact) => documentsComparisonRow(artifact, prices)),
    Array.sort(Order.mapInput(Order.number, rowCost)),
  );

  return {
    comparable:
      Array.dedupe(Array.map(rows, (row) => `${row.corpusHash}:${row.promptVersion}`)).length <=
        1 && Array.dedupe(Array.map(rows, (row) => row.judgeModel ?? "")).length <= 1,
    rows,
    cheapestAcceptable: pipe(
      Array.findFirst(rows, (row) => row.acceptable === true),
      Option.map((row) => row.model),
      Option.getOrNull,
    ),
  };
};

export type DocumentsComparison = ReturnType<typeof compareDocumentsArtifacts>;
