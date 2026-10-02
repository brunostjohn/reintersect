import type {
  LoadMetrics,
  MetricStats,
  TargetResult,
  TargetSummary,
  Verdict,
  VerdictMetric,
} from "./types.ts";
import { Array, Option, Order, Record } from "effect";

const COLD_ALLOWANCE_MS = 2000;

const WARM_BUDGET_MS = 2000;

const LABEL_WIDTH = 20;

const CELL_WIDTH = 10;

interface TableMetric {
  readonly label: string;
  readonly read: (load: LoadMetrics) => number | null;
}

const TABLE_METRICS: ReadonlyArray<TableMetric> = [
  { label: "navigationMs", read: (load) => load.navigationMs },
  { label: "fcpMs", read: (load) => load.fcpMs },
  { label: "readyMs", read: (load) => load.readyMs },
  { label: "requests", read: (load) => load.requests },
  { label: "depth", read: (load) => load.depth },
  { label: "fromCache", read: (load) => load.fromCache },
  { label: "rei-auth grant", read: (load) => load.serverTiming.authByDesc.grant ?? 0 },
  { label: "rei-auth authorize", read: (load) => load.serverTiming.authByDesc.authorize ?? 0 },
];

const quantile = (values: ReadonlyArray<number>, fraction: number) =>
  Array.match(Array.sort(values, Order.number), {
    onEmpty: () => Option.none<number>(),
    onNonEmpty: (sorted) => {
      const position = (sorted.length - 1) * fraction;
      const lower = sorted[Math.floor(position)];
      const upper = sorted[Math.ceil(position)];

      return Option.some(lower + (upper - lower) * (position - Math.floor(position)));
    },
  });

const present = (loads: ReadonlyArray<LoadMetrics>, read: TableMetric["read"]) =>
  Array.filterMap(loads, (load) => Option.fromNullable(read(load)));

const phaseStats = (loads: ReadonlyArray<LoadMetrics>) =>
  Record.fromEntries(
    TABLE_METRICS.map(({ label, read }) => {
      const values = present(loads, read);
      const stats = {
        p50: Option.getOrNull(quantile(values, 0.5)),
        p90: Option.getOrNull(quantile(values, 0.9)),
      };

      return [label, stats] as const;
    }),
  );

export const summarizeTarget = (target: TargetResult) => ({
  name: target.name,
  url: target.url,
  runs: target.runs.length,
  cold: phaseStats(target.runs.map((run) => run.cold)),
  warm: phaseStats(target.runs.map((run) => run.warm)),
});

interface VerdictOptions {
  readonly preview: TargetResult;
  readonly local: Option.Option<TargetResult>;
  readonly metric: VerdictMetric;
}

export const verdictFor = ({ preview, local, metric }: VerdictOptions) => {
  const median = (loads: ReadonlyArray<LoadMetrics>) =>
    quantile(
      present(loads, (load) => load[metric]),
      0.5,
    );
  const coldPreview = median(preview.runs.map((run) => run.cold));
  const coldLocal = Option.flatMap(local, (target) => median(target.runs.map((run) => run.cold)));
  const warmPreview = median(preview.runs.map((run) => run.warm));

  return {
    metric,
    coldPreviewMs: Option.getOrNull(coldPreview),
    coldLocalMs: Option.getOrNull(coldLocal),
    coldPass: Option.getOrNull(
      Option.zipWith(
        coldPreview,
        coldLocal,
        (previewMs, localMs) => previewMs <= localMs + COLD_ALLOWANCE_MS,
      ),
    ),
    warmPreviewMs: Option.getOrNull(warmPreview),
    warmPass: Option.getOrNull(Option.map(warmPreview, (previewMs) => previewMs <= WARM_BUDGET_MS)),
  };
};

export const formatNumber = (value: number | null, unit = "") =>
  Option.match(Option.fromNullable(value), {
    onNone: () => "-",
    onSome: (known) => `${Math.round(known)}${unit}`,
  });

const formatDelta = (value: Option.Option<number>) =>
  Option.match(value, {
    onNone: () => "-",
    onSome: (delta) => `${delta >= 0 ? "+" : ""}${Math.round(delta)}`,
  });

const passLabel = (pass: boolean | null) =>
  Option.match(Option.fromNullable(pass), {
    onNone: () => "n/a",
    onSome: (passed) => (passed ? "PASS" : "FAIL"),
  });

const tableRow = (label: string, cells: ReadonlyArray<string>) =>
  [label.padEnd(LABEL_WIDTH), ...cells.map((cell) => cell.padStart(CELL_WIDTH))].join("");

const targetTable = (summary: TargetSummary) => [
  `${summary.name} ${summary.url} (${summary.runs} runs)`,
  tableRow("", ["cold p50", "cold p90", "warm p50", "warm p90"]),
  ...TABLE_METRICS.map(({ label }) =>
    tableRow(
      label,
      [
        summary.cold[label].p50,
        summary.cold[label].p90,
        summary.warm[label].p50,
        summary.warm[label].p90,
      ].map((value) => formatNumber(value)),
    ),
  ),
];

const p50Delta = (preview: MetricStats, local: MetricStats) =>
  Option.zipWith(
    Option.fromNullable(preview.p50),
    Option.fromNullable(local.p50),
    (previewValue, localValue) => previewValue - localValue,
  );

const deltaTable = (preview: TargetSummary, local: TargetSummary) => [
  "preview - local (p50)",
  tableRow("", ["cold", "warm"]),
  ...TABLE_METRICS.map(({ label }) =>
    tableRow(
      label,
      [
        p50Delta(preview.cold[label], local.cold[label]),
        p50Delta(preview.warm[label], local.warm[label]),
      ].map(formatDelta),
    ),
  ),
];

const verdictLines = (verdict: Verdict) => [
  `targets on ${verdict.metric} p50`,
  `cold preview ${formatNumber(verdict.coldPreviewMs, "ms")} <= local ${formatNumber(verdict.coldLocalMs, "ms")} + ${COLD_ALLOWANCE_MS}ms: ${passLabel(verdict.coldPass)}`,
  `warm preview ${formatNumber(verdict.warmPreviewMs, "ms")} <= ${WARM_BUDGET_MS}ms: ${passLabel(verdict.warmPass)}`,
];

interface ReportOptions {
  readonly preview: TargetSummary;
  readonly local: Option.Option<TargetSummary>;
  readonly verdict: Verdict;
}

export const formatReport = ({ preview, local, verdict }: ReportOptions) =>
  [
    ...targetTable(preview),
    "",
    ...Option.match(local, {
      onNone: () => [],
      onSome: (localSummary) => [
        ...targetTable(localSummary),
        "",
        ...deltaTable(preview, localSummary),
        "",
      ],
    }),
    ...verdictLines(verdict),
  ].join("\n");
