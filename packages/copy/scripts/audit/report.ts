import type { Category, Finding } from "#audit/types";
import { Array, Order, pipe, Record } from "effect";

export interface FrequencyRow {
  readonly value: string;
  readonly count: number;
  readonly files: number;
}

const NON_COPY: ReadonlySet<Category> = new Set(["catalog", "warning", "suppression", "parse"]);

const FREQUENCY_THRESHOLD = 3;

const byLocation = Order.combine(
  Order.mapInput(Order.string, (finding: Finding) => finding.file),
  Order.combine(
    Order.mapInput(Order.number, (finding: Finding) => finding.line),
    Order.mapInput(Order.number, (finding: Finding) => finding.column),
  ),
);

export const isFailure = (finding: Finding) => !finding.ignored && finding.category !== "warning";

export const formatFinding = (finding: Finding) =>
  `${finding.file}:${finding.line}:${finding.column}  [${finding.category}]  ${JSON.stringify(finding.text)}${
    finding.ignored ? `  (ignored: ${finding.reason ?? "no reason"})` : ""
  }`;

export const formatReport = (findings: ReadonlyArray<Finding>, verbose: boolean) => {
  const shown = Array.sort(
    findings.filter((finding) => verbose || !finding.ignored),
    byLocation,
  );
  const groups = Object.values(Array.groupBy(shown, (finding) => finding.file));
  const totals = pipe(
    findings.filter(isFailure),
    Array.groupBy((finding) => finding.category),
    Record.toEntries,
    Array.map(([category, items]) => `${category}: ${items.length}`),
    Array.sort(Order.string),
  );
  const failures = findings.filter(isFailure).length;
  const ignored = findings.filter((finding) => finding.ignored).length;

  return [
    ...groups.map((group) => group.map(formatFinding).join("\n")),
    [
      ...totals,
      `ignored: ${ignored}`,
      failures === 0 ? "copy audit passed" : `copy audit failed: ${failures} findings`,
    ].join("\n"),
  ].join("\n\n");
};

export const frequencyOf = (findings: ReadonlyArray<Finding>): ReadonlyArray<FrequencyRow> =>
  pipe(
    findings.filter((finding) => !(finding.ignored || NON_COPY.has(finding.category))),
    Array.groupBy((finding) => finding.text),
    Record.toEntries,
    Array.map(([value, group]) => ({
      value,
      count: group.length,
      files: new Set(group.map((finding) => finding.file)).size,
    })),
    Array.filter((row) => row.count >= FREQUENCY_THRESHOLD),
    Array.sort(
      Order.combine(
        Order.reverse(Order.mapInput(Order.number, (row: FrequencyRow) => row.count)),
        Order.mapInput(Order.string, (row: FrequencyRow) => row.value),
      ),
    ),
  );

export const formatFrequency = (rows: ReadonlyArray<FrequencyRow>) =>
  [
    "count  files  value",
    ...rows.map(
      (row) =>
        `${String(row.count).padStart(5)}  ${String(row.files).padStart(5)}  ${JSON.stringify(row.value)}`,
    ),
  ].join("\n");
