import type { LiveMetricsAcrossRuns, LiveReport } from "./liveSummary";
import { Array } from "effect";

interface LiveTableIdentity {
  readonly model: string;
  readonly promptVersion: string;
  readonly reportPath: string;
}

const TABLE_ROWS: ReadonlyArray<readonly [string, keyof LiveMetricsAcrossRuns]> = [
  ["notes and owned actions recall", "barRecall"],
  ["notes and owned actions precision", "barPrecision"],
  ["owner accuracy", "ownerAccuracy"],
  ["invented notes (noNotes windows)", "inventedNotes"],
  ["agenda covered recall", "coveredRecall"],
  ["agenda covered extra", "coveredExtra"],
  ["overall recall", "overallRecall"],
  ["overall precision", "overallPrecision"],
  ["note recall", "noteRecall"],
  ["note precision", "notePrecision"],
  ["action recall", "actionRecall"],
  ["action precision", "actionPrecision"],
  ["ask recall", "askRecall"],
  ["ask precision", "askPrecision"],
  ["agreement recall", "agreementRecall"],
  ["agreement precision", "agreementPrecision"],
  ["headlines over the length limit", "headlineTooLong"],
  ["headlines starting upper case", "headlineCapitalized"],
  ["topics over the limit", "topicsOverMax"],
];

const LABEL_WIDTH = 36;

const VALUE_WIDTH = 8;

const cell = (value: number | null) =>
  (value === null ? "n/a" : String(value)).padStart(VALUE_WIDTH);

export const renderLiveTable = (report: LiveReport, identity: LiveTableIdentity) => {
  const { integrity, resources, bar, summary } = report;

  return Array.join(
    [
      `calls live  model ${identity.model}  prompt ${identity.promptVersion}  windows ${integrity.windows}  runs ${integrity.runs}`,
      `integrity   planned ${integrity.planned}  completed ${integrity.completed}  failed ${integrity.failed}  dropped ${JSON.stringify(integrity.droppedItems)}`,
      `resources   cost $${resources.costUsd}  input ${resources.inputTokens}  output ${resources.outputTokens}  latency p50 ${resources.latencyMs.p50} ms  p95 ${resources.latencyMs.p95} ms  max ${resources.latencyMs.max} ms  over 4 s ${resources.overProductionTimeout}`,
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
