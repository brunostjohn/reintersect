import type { EvalGate } from "./gates";
import type { SubsetSummary } from "./metrics";
import { Array, Option, Order, pipe, Record } from "effect";
import { renderColumns } from "#evals/slack/grouping/columns";

const percent = (value: number) => `${(value * 100).toFixed(1)}%`;

const optionalPercent = (value: Option.Option<number>) =>
  Option.match(value, { onNone: () => "-", onSome: percent });

const SUMMARY_HEADER = [
  "set",
  "n",
  "top-1",
  "any",
  "web-eq top-1",
  "base n",
  "ours top-1",
  "comp top-1",
  "ours any",
  "comp any",
  "tok p50",
  "tok p90",
  "ms p50",
  "ms p90",
];

const summaryRow = (label: string, summary: SubsetSummary) => [
  label,
  String(summary.queries),
  percent(summary.top1),
  percent(summary.any),
  percent(summary.webEquivalentTop1),
  String(summary.baselineQueries),
  optionalPercent(summary.oursOnBaselineTop1),
  optionalPercent(summary.composioTop1),
  optionalPercent(summary.oursOnBaselineAny),
  optionalPercent(summary.composioAny),
  String(summary.tokensP50),
  String(summary.tokensP90),
  String(summary.latencyP50),
  String(summary.latencyP90),
];

export const renderSummaryTable = (
  summaries: ReadonlyArray<readonly [string, Option.Option<SubsetSummary>]>,
) =>
  Array.join(
    renderColumns([
      SUMMARY_HEADER,
      ...Array.filterMap(summaries, ([label, summary]) =>
        Option.map(summary, (value) => summaryRow(label, value)),
      ),
    ]),
    "\n",
  );

export const renderToolkitTable = (title: string, byToolkit: Record<string, SubsetSummary>) =>
  Array.join(
    [
      title,
      ...renderColumns([
        SUMMARY_HEADER,
        ...pipe(
          Record.toEntries(byToolkit),
          Array.sort(
            Order.mapInput(Order.string, ([toolkit]: readonly [string, SubsetSummary]) => toolkit),
          ),
          Array.map(([toolkit, summary]) => summaryRow(toolkit, summary)),
        ),
      ]),
    ],
    "\n",
  );

export const renderGates = (gates: ReadonlyArray<EvalGate>) =>
  Array.join(
    renderColumns([
      ["gate", "result", "detail"],
      ...Array.map(gates, ({ name, passed, detail }) => [name, passed ? "pass" : "FAIL", detail]),
    ]),
    "\n",
  );
