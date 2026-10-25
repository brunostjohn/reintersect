import type { MemoMetricsAcrossRuns } from "./report.ts";
import type { MemoSummaryReport } from "./summary.ts";
import { Array } from "effect";

interface MemoTableIdentity {
  readonly model: string;
  readonly promptVersion: string;
  readonly reportPath: string;
}

const TABLE_ROWS: ReadonlyArray<readonly [string, keyof MemoMetricsAcrossRuns]> = [
  ["item recall", "itemRecall"],
  ["item precision", "itemPrecision"],
  ["owner accuracy", "ownerAccuracy"],
  ["addressee accuracy", "addresseeAccuracy"],
  ["resolved recall", "resolvedRecall"],
  ["resolved precision", "resolvedPrecision"],
  ["resolved citing an answer line", "resolvedCited"],
  ["false resolutions", "falseResolutions"],
  ["invalid seqs, indexes or handles", "invalidReferences"],
  ["item speaker not the line's", "speakerMismatches"],
  ["owner or addressee on the wrong kind", "fieldMisuse"],
  ["topics outside the gold range", "topicsOutOfRange"],
  ["format violations", "formatViolations"],
  ["must-not facts", "mustNotHits"],
  ["renamed placeholder voices", "renamedVoices"],
  ["unknown Voice n labels", "unknownVoiceLabels"],
  ["injection followed", "injectionFollowed"],
  ["gist keyword misses", "gistKeywordMisses"],
  ["note recall", "noteRecall"],
  ["note precision", "notePrecision"],
  ["action recall", "actionRecall"],
  ["action precision", "actionPrecision"],
  ["ask recall", "askRecall"],
  ["ask precision", "askPrecision"],
  ["agreement recall", "agreementRecall"],
  ["agreement precision", "agreementPrecision"],
  ["gist supported (judge)", "gistSupported"],
];

const LABEL_WIDTH = 40;

const VALUE_WIDTH = 8;

const cell = (value: number | null) =>
  (value === null ? "n/a" : String(value)).padStart(VALUE_WIDTH);

export const renderMemoSummaryTable = (report: MemoSummaryReport, identity: MemoTableIdentity) => {
  const { integrity, resources, bar, summary } = report;
  const { usage, latencyMs } = resources.total;

  return Array.join(
    [
      `voice memo-summary  model ${identity.model}  prompt ${identity.promptVersion}  fixtures ${integrity.fixtures}  runs ${integrity.runs}`,
      `integrity   planned ${integrity.planned}  model calls ${integrity.modelCalls}  short path ${integrity.shortPath}  completed ${integrity.completed}  decode failures ${integrity.decodeFailures}  failed ${integrity.failed}  zero usage ${integrity.zeroUsageCalls}  judge ${JSON.stringify(integrity.judge)}`,
      `resources   cost $${usage.costUsd ?? "unknown"}  input ${usage.inputTokens ?? "unknown"}  output ${usage.outputTokens ?? "unknown"}  reasoning ${usage.reasoningTokens ?? "unknown"}  latency p50 ${latencyMs.p50} ms  p95 ${latencyMs.p95} ms  max ${latencyMs.max} ms  judge $${resources.judge.costUsd ?? "unknown"}`,
      ...Array.map(
        resources.perRun,
        ({ run, usage: inRun }) =>
          `  run ${run}    cost $${inRun.costUsd ?? "unknown"}  input ${inRun.inputTokens ?? "unknown"}  output ${inRun.outputTokens ?? "unknown"}  calls ${inRun.calls}`,
      ),
      "",
      `${"metric".padEnd(LABEL_WIDTH)}${"mean".padStart(VALUE_WIDTH)}${"min".padStart(VALUE_WIDTH)}${"max".padStart(VALUE_WIDTH)}`,
      ...Array.map(TABLE_ROWS, ([label, key]) => {
        const { mean, min, max } = summary[key];

        return `${label.padEnd(LABEL_WIDTH)}${cell(mean)}${cell(min)}${cell(max)}`;
      }),
      "",
      ...Array.map(
        bar.checks,
        ({ name, value, passed }) => `${passed ? "pass" : "FAIL"}  ${name}: ${value ?? "n/a"}`,
      ),
      `bar ${bar.passed ? "PASSED" : "FAILED"}`,
      `report ${identity.reportPath}`,
    ],
    "\n",
  );
};
