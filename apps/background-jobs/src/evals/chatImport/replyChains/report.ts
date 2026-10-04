import type { ReplyChainThresholds } from "#chatImport/replyChains/questions";
import type { CaseScore, SweepRow } from "#evals/chatImport/replyChains/metrics";
import type { ReplyChainArtifact } from "#evals/chatImport/replyChains/types";
import { Array, Option } from "effect";
import {
  categoryAccuracy,
  PRECISION_FLOOR,
  pooledScore,
  recommendThresholds,
  scoreRuns,
  signalSeparation,
  sweepThresholds,
  usageSummary,
} from "#evals/chatImport/replyChains/metrics";
import { renderColumns } from "#evals/slack/grouping/columns";

const SWEEP_ROWS_SHOWN = 12;

const formatNumber = (value: number | null) => {
  if (value === null) return "n/a";

  return Number.isInteger(value) ? String(value) : value.toFixed(3);
};

const formatThresholds = ({ conversationMin, smallTalkMax, substanceMin }: ReplyChainThresholds) =>
  `conversation>=${formatNumber(conversationMin)} smallTalk<=${formatNumber(smallTalkMax)} substance>=${formatNumber(substanceMin)}`;

const scoreCells = (score: CaseScore) => [
  formatNumber(score.precision),
  formatNumber(score.recall),
  formatNumber(score.f1),
  String(score.falsePositives.length),
  String(score.falseNegatives.length),
  String(score.failed),
];

export const summarizeArtifact = (
  artifact: ReplyChainArtifact,
  thresholds: ReplyChainThresholds,
) => {
  const sweep = sweepThresholds(artifact.results);

  return {
    thresholds,
    perRun: scoreRuns(artifact.results, thresholds),
    pooled: pooledScore(artifact.results, thresholds),
    separation: signalSeparation(artifact.results),
    sweep,
    recommended: recommendThresholds(sweep),
    categories: categoryAccuracy(artifact.results, thresholds),
    usage: usageSummary(artifact.results),
  };
};

export type ReplyChainSummary = ReturnType<typeof summarizeArtifact>;

const sweepTable = (rows: ReadonlyArray<SweepRow>) =>
  renderColumns([
    [
      "conversation>=",
      "smallTalk<=",
      "substance>=",
      "precision",
      "recall",
      "f1",
      "fp",
      "fn",
      "failed",
    ],
    ...Array.map(Array.take(rows, SWEEP_ROWS_SHOWN), ({ thresholds, score }) => [
      formatNumber(thresholds.conversationMin),
      formatNumber(thresholds.smallTalkMax),
      formatNumber(thresholds.substanceMin),
      ...scoreCells(score),
    ]),
  ]);

const listIds = (label: string, ids: ReadonlyArray<string>) =>
  `${label} (${ids.length}): ${ids.length === 0 ? "none" : Array.join(Array.dedupe(ids), ", ")}`;

export const renderSummary = (artifact: ReplyChainArtifact, summary: ReplyChainSummary) =>
  Array.join(
    [
      `reply chains, corpus ${artifact.identity.corpusVersion}, questions ${artifact.identity.questionsVersion}, model ${artifact.identity.model}, ${artifact.identity.runs} runs, ${artifact.identity.cases} cases`,
      `thresholds ${formatThresholds(summary.thresholds)}`,
      "",
      ...renderColumns([
        ["run", "precision", "recall", "f1", "fp", "fn", "failed"],
        ...Array.map(summary.perRun, (score) => [String(score.run), ...scoreCells(score)]),
        ["pooled", ...scoreCells(summary.pooled)],
      ]),
      "",
      listIds("false positives", summary.pooled.falsePositives),
      listIds("false negatives", summary.pooled.falseNegatives),
      "",
      `separation (AUC, promote vs keep): conversation ${formatNumber(summary.separation.conversation)}, not small talk ${formatNumber(summary.separation.notSmallTalk)}, substance ${formatNumber(summary.separation.substance)}`,
      `usage: ${summary.usage.requests} requests, ${summary.usage.inputTokens} input tokens (mean ${formatNumber(summary.usage.meanInputTokens)}), latency p50 ${formatNumber(summary.usage.latencyP50Ms)} ms, p95 ${formatNumber(summary.usage.latencyP95Ms)} ms`,
      "",
      `threshold sweep, best recall first (top ${SWEEP_ROWS_SHOWN} of ${summary.sweep.length})`,
      ...sweepTable(summary.sweep),
      Option.match(summary.recommended, {
        onNone: () => `no threshold reaches precision ${PRECISION_FLOOR}`,
        onSome: ({ thresholds, score }) =>
          `recommended (precision >= ${PRECISION_FLOOR}, best recall): ${formatThresholds(thresholds)} precision ${formatNumber(score.precision)} recall ${formatNumber(score.recall)}`,
      }),
      "",
      ...renderColumns([
        ["category", "cases", "accuracy"],
        ...Array.map(summary.categories, ({ category, cases, accuracy }) => [
          category,
          String(cases),
          formatNumber(accuracy),
        ]),
      ]),
    ],
    "\n",
  );
