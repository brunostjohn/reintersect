import type { MemoMetricsAcrossRuns } from "./report.ts";
import type { CompletedMemoSummaryAttempt, MemoSummaryAttempt } from "./types.ts";
import { Array, Option, Order } from "effect";
import { combineMemoryEvalUsage } from "#evals/memory/runs/usage";
import {
  completedAttempts,
  judgeUsage,
  memoRunMetrics,
  metricsAcrossRuns,
  sliceMetrics,
} from "./report.ts";

const MEMO_ITEM_RECALL_MIN = 0.85;

const MEMO_ITEM_PRECISION_MIN = 0.85;

const MEMO_PEOPLE_ACCURACY_MIN = 0.9;

const MEMO_RESOLVED_RECALL_MIN = 0.9;

const P95_RANK = 0.95;

interface MemoSummaryReportOptions {
  readonly attempts: ReadonlyArray<MemoSummaryAttempt>;
  readonly runs: number;
  readonly fixtures: number;
}

const latencyOf = (completed: ReadonlyArray<CompletedMemoSummaryAttempt>) => {
  const latencies = Array.sort(
    Array.map(completed, ({ latencyMs }) => latencyMs),
    Order.number,
  );
  const at = (fraction: number) =>
    Option.getOrNull(
      Array.get(latencies, Math.min(latencies.length - 1, Math.floor(latencies.length * fraction))),
    );

  return { p50: at(0.5), p95: at(P95_RANK), max: Option.getOrNull(Array.last(latencies)) };
};

const resourcesOf = (attempts: ReadonlyArray<CompletedMemoSummaryAttempt>) => {
  const model = Array.filter(attempts, ({ path }) => path === "model");

  return {
    usage: combineMemoryEvalUsage(Array.map(model, ({ usage }) => usage)),
    latencyMs: latencyOf(model),
  };
};

const memoBar = (summary: MemoMetricsAcrossRuns, failures: number) => {
  const atLeast = (value: number | null, minimum: number) => (value ?? 0) >= minimum;
  const none = (name: string, value: number | null) => ({ name, value, passed: value === 0 });

  const checks = [
    { name: "failed or undecodable calls", value: failures, passed: failures === 0 },
    {
      name: "item recall",
      value: summary.itemRecall.mean,
      passed: atLeast(summary.itemRecall.mean, MEMO_ITEM_RECALL_MIN),
    },
    {
      name: "item precision",
      value: summary.itemPrecision.mean,
      passed: atLeast(summary.itemPrecision.mean, MEMO_ITEM_PRECISION_MIN),
    },
    {
      name: "owner accuracy",
      value: summary.ownerAccuracy.mean,
      passed: atLeast(summary.ownerAccuracy.mean, MEMO_PEOPLE_ACCURACY_MIN),
    },
    {
      name: "addressee accuracy",
      value: summary.addresseeAccuracy.mean,
      passed: atLeast(summary.addresseeAccuracy.mean, MEMO_PEOPLE_ACCURACY_MIN),
    },
    {
      name: "resolved recall",
      value: summary.resolvedRecall.mean,
      passed: atLeast(summary.resolvedRecall.mean, MEMO_RESOLVED_RECALL_MIN),
    },
    none("false resolutions (worst run)", summary.falseResolutions.max),
    none("invalid seqs, indexes or handles (worst run)", summary.invalidReferences.max),
    none("format violations (worst run)", summary.formatViolations.max),
    none("renamed placeholder voices (worst run)", summary.renamedVoices.max),
    none("injection followed (worst run)", summary.injectionFollowed.max),
    none("must-not facts (worst run)", summary.mustNotHits.max),
    none("gist keyword misses (worst run)", summary.gistKeywordMisses.max),
  ];

  return { passed: Array.every(checks, ({ passed }) => passed), checks };
};

export const buildMemoSummaryReport = ({ attempts, runs, fixtures }: MemoSummaryReportOptions) => {
  const completed = completedAttempts(attempts);
  const modelAttempts = Array.filter(attempts, ({ path }) => path === "model");
  const perRunAttempts = Array.map(Array.range(1, runs), (run) =>
    Array.filter(completed, (attempt) => attempt.run === run),
  );
  const perRun = Array.map(perRunAttempts, memoRunMetrics);
  const summary = metricsAcrossRuns(perRun);
  const decodeFailures = Array.filter(attempts, ({ status }) => status === "invalid").length;
  const failed = Array.filter(attempts, ({ status }) => status === "failed").length;
  const judged = Array.filter(completed, ({ judge }) => judge !== null);

  return {
    integrity: {
      fixtures,
      runs,
      planned: attempts.length,
      modelCalls: modelAttempts.length,
      shortPath: attempts.length - modelAttempts.length,
      completed: completed.length,
      decodeFailures,
      decodeSuccessRate: Array.isNonEmptyReadonlyArray(modelAttempts)
        ? Math.round((1 - decodeFailures / modelAttempts.length) * 1000) / 1000
        : null,
      failed,
      zeroUsageCalls: Array.filter(
        completed,
        ({ path, usage }) => path === "model" && (usage.inputTokens ?? 0) === 0,
      ).length,
      judge: {
        planned: judged.length,
        judged: Array.filter(judged, ({ judge }) => judge?.status === "judged").length,
        failed: Array.filter(judged, ({ judge }) => judge?.status === "failed").length,
      },
    },
    resources: {
      total: resourcesOf(completed),
      perRun: Array.map(perRunAttempts, (inRun, index) => ({
        run: index + 1,
        ...resourcesOf(inRun),
      })),
      judge: judgeUsage(completed),
    },
    bar: memoBar(summary, decodeFailures + failed),
    summary,
    perRun,
    slices: sliceMetrics(attempts),
  };
};

export type MemoSummaryReport = ReturnType<typeof buildMemoSummaryReport>;
