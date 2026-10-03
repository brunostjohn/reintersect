import type {
  GroupingGateCheck,
  GroupingReveal,
  GroupingSummaryRow,
} from "#evals/slack/grouping/types";
import { Array, Option, Record, Schema } from "effect";
import { renderColumns } from "#evals/slack/grouping/columns";

const EVERY_REVEAL: ReadonlyArray<GroupingReveal> = ["none", "export", "sample"];

const PRODUCTION_REVEALS: ReadonlyArray<GroupingReveal> = ["export", "sample"];

interface GroupingGate {
  readonly gate: string;
  readonly bound: GroupingGateCheck["bound"];
  readonly threshold: number;
  readonly reveals: ReadonlyArray<GroupingReveal>;
  readonly read: (row: GroupingSummaryRow) => number;
}

const GROUPING_GATES: ReadonlyArray<GroupingGate> = [
  {
    gate: "structural failures",
    bound: "atMost",
    threshold: 0,
    reveals: EVERY_REVEAL,
    read: (row) => row.structuralFailures,
  },
  {
    gate: "placement coverage",
    bound: "atLeast",
    threshold: 1,
    reveals: PRODUCTION_REVEALS,
    read: (row) => row.placementCoverage,
  },
  {
    gate: "inactive precision",
    bound: "atLeast",
    threshold: 1,
    reveals: EVERY_REVEAL,
    read: (row) => row.inactivePrecision,
  },
  {
    gate: "bot feed recall",
    bound: "atLeast",
    threshold: 0.8,
    reveals: ["sample"],
    read: (row) => row.botFeedRecall,
  },
  {
    gate: "bot feed precision",
    bound: "atLeast",
    threshold: 0.99,
    reveals: ["sample"],
    read: (row) => row.botFeedPrecision,
  },
];

export class SlackGroupingGateFailedError extends Schema.TaggedError<SlackGroupingGateFailedError>()(
  "SlackGroupingGateFailedError",
  {
    artifactPath: Schema.String,
    failures: Schema.Array(Schema.String),
    message: Schema.String,
  },
) {}

interface CheckGatesOptions {
  readonly reveal: GroupingReveal;
  readonly summary: ReadonlyArray<GroupingSummaryRow>;
}

export const checkGroupingGates = ({ reveal, summary }: CheckGatesOptions) =>
  Array.flatMap(summary, (row) =>
    Array.filterMap(GROUPING_GATES, (gate) =>
      Option.liftPredicate(gate, () => gate.reveals.includes(reveal)).pipe(
        Option.map((applied) => {
          const measured = applied.read(row);

          return {
            size: row.size,
            pass: row.pass,
            gate: applied.gate,
            bound: applied.bound,
            threshold: applied.threshold,
            measured,
            passed:
              applied.bound === "atLeast"
                ? measured >= applied.threshold
                : measured <= applied.threshold,
          };
        }),
      ),
    ),
  );

const formatValue = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(3));

const describeGateFailure = (check: GroupingGateCheck) =>
  `${check.size} ${check.pass}: ${check.gate} is ${formatValue(check.measured)}, needs ${check.bound === "atLeast" ? "at least" : "at most"} ${formatValue(check.threshold)}`;

export const gateFailures = (checks: ReadonlyArray<GroupingGateCheck>) =>
  Array.filterMap(checks, (check) =>
    check.passed ? Option.none() : Option.some(describeGateFailure(check)),
  );

const gateCell = (checks: ReadonlyArray<GroupingGateCheck>, gate: GroupingGate) =>
  Option.match(
    Array.findFirst(checks, (check) => check.gate === gate.gate),
    {
      onNone: () => "n/a",
      onSome: (check) => `${formatValue(check.measured)} ${check.passed ? "ok" : "FAIL"}`,
    },
  );

export const renderGateLines = (checks: ReadonlyArray<GroupingGateCheck>) => {
  const failures = gateFailures(checks);
  const rows = Array.map(
    Record.values(Array.groupBy(checks, (check) => `${check.size} ${check.pass}`)),
    (rowChecks) => [
      String(Array.headNonEmpty(rowChecks).size),
      Array.headNonEmpty(rowChecks).pass,
      ...Array.map(GROUPING_GATES, (gate) => gateCell(rowChecks, gate)),
    ],
  );

  return [
    Array.isEmptyReadonlyArray(failures)
      ? `gates PASS (${checks.length} checks)`
      : `gates FAIL (${failures.length} of ${checks.length} checks)`,
    ...renderColumns([
      ["size", "pass", ...Array.map(GROUPING_GATES, (gate) => gate.gate)],
      ...rows,
    ]),
    ...Array.map(failures, (failure) => `FAIL ${failure}`),
  ];
};
