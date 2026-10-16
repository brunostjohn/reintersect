import type { CheckFinding, CheckReport, LogEntryView, TableView } from "./types";
import { Array, pipe } from "effect";

const COLUMN_GAP = "  ";

export const buildFailedText = (messages: ReadonlyArray<string>) =>
  Array.join(["Couldn't build your app:", ...messages], "\n");

export const formatTimestamp = (date: Date) => date.toISOString().replace("T", " ").slice(0, 19);

export const formatTable = ({ columns, rows }: TableView) => {
  const header = Array.map(columns, ({ title }) => title);
  const cells = Array.map(rows, (row) => Array.map(columns, ({ key }) => row[key] ?? ""));
  const widths = Array.map(header, (title, column) =>
    Math.max(title.length, ...Array.map(cells, (row) => (row[column] ?? "").length)),
  );
  const line = (values: ReadonlyArray<string>) =>
    pipe(
      values,
      Array.map((value, column) => value.padEnd(widths[column] ?? value.length)),
      Array.join(COLUMN_GAP),
    ).trimEnd();

  return Array.join([line(header), ...Array.map(cells, line)], "\n");
};

export const formatLogHeadline = (entry: LogEntryView) =>
  `${formatTimestamp(entry.receivedAt)}  ${entry.outcome}  ${entry.deliveryId ?? "route"}  ${entry.cpuTimeMs} ms CPU`;

export const formatLogEntry = (entry: LogEntryView) =>
  Array.join(
    [
      formatLogHeadline(entry),
      ...Array.map(entry.logs, ({ level, message }) => `  ${level.padEnd(5)} ${message}`),
      ...Array.map(entry.exceptions, ({ name, message }) => `  ! ${name}: ${message}`),
      ...(entry.truncated ? [`  (${entry.droppedLogs} more lines were dropped)`] : []),
    ],
    "\n",
  );

export const findingLocation = ({ file, line, column }: CheckFinding) =>
  file === undefined ? "" : [file, line, column].filter((part) => part !== undefined).join(":");

export const countFindings = ({ findings }: CheckReport) => ({
  errors: Array.filter(findings, ({ severity }) => severity === "error").length,
  warnings: Array.filter(findings, ({ severity }) => severity === "warning").length,
  notes: Array.filter(findings, ({ severity }) => severity === "info").length,
});

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

export const findingsSummary = (report: CheckReport) => {
  const { errors, warnings, notes } = countFindings(report);

  return report.findings.length === 0
    ? "No problems found."
    : `${plural(errors, "error")}, ${plural(warnings, "warning")}, ${plural(notes, "note")}.`;
};

export const formatFinding = (finding: CheckFinding) =>
  Array.join(
    [
      `${finding.severity.padEnd(7)} ${[findingLocation(finding), finding.message].filter(Boolean).join("  ")} (${finding.code})`,
      ...(finding.hint === undefined ? [] : [`        ${finding.hint}`]),
    ],
    "\n",
  );
