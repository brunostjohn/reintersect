import type {
  GateCheck,
  MatchingIdentity,
  RunMetrics,
} from "#evals/chatImport/memberMatching/types";
import { Array, Option, Schema } from "effect";
import { metricsAtFloor } from "#evals/chatImport/memberMatching/score";

export const MATCHING_PRECISION_GATE = 0.98;

export const MATCHING_SHORTLIST_RECALL_GATE = 0.97;

export const MATCHING_RECALL_TARGET = 0.8;

export const MATCHING_ONLINE_RUNS_GATE = 3;

interface MatchingGate {
  readonly gate: string;
  readonly bound: GateCheck["bound"];
  readonly threshold: number;
  readonly online: boolean;
  readonly read: (row: RunMetrics, identity: MatchingIdentity) => number | null;
}

const RUN_GATES: ReadonlyArray<MatchingGate> = [
  {
    gate: "shortlist recall",
    bound: "atLeast",
    threshold: MATCHING_SHORTLIST_RECALL_GATE,
    online: false,
    read: (row) => row.shortlistRecall,
  },
  {
    gate: "precision at the floor",
    bound: "atLeast",
    threshold: MATCHING_PRECISION_GATE,
    online: true,
    read: (row, identity) => metricsAtFloor(row, identity.floor)?.precision ?? null,
  },
  {
    gate: "unanswered members",
    bound: "atMost",
    threshold: 0,
    online: true,
    read: (row) => row.calls.unanswered,
  },
];

export class MemberMatchingGateFailedError extends Schema.TaggedError<MemberMatchingGateFailedError>()(
  "MemberMatchingGateFailedError",
  { artifactPath: Schema.String, failures: Schema.Array(Schema.String), message: Schema.String },
) {}

interface PassesOptions {
  readonly bound: GateCheck["bound"];
  readonly measured: number | null;
  readonly threshold: number;
}

const passes = ({ bound, measured, threshold }: PassesOptions) =>
  measured !== null && (bound === "atLeast" ? measured >= threshold : measured <= threshold);

export const checkMatchingGates = (identity: MatchingIdentity, runs: ReadonlyArray<RunMetrics>) =>
  [
    ...Array.flatMap(runs, (row) =>
      Array.filterMap(RUN_GATES, ({ gate, bound, threshold, online, read }) =>
        Option.liftPredicate(
          {
            run: row.run,
            gate,
            bound,
            threshold,
            measured: read(row, identity),
            passed: passes({ bound, measured: read(row, identity), threshold }),
          },
          () => !(online && identity.offline),
        ),
      ),
    ),
    ...(identity.offline
      ? []
      : [
          {
            run: 0,
            gate: "online runs",
            bound: "atLeast" as const,
            threshold: MATCHING_ONLINE_RUNS_GATE,
            measured: runs.length,
            passed: runs.length >= MATCHING_ONLINE_RUNS_GATE,
          },
        ]),
  ] satisfies ReadonlyArray<GateCheck>;

export const formatMetric = (value: number | null) => {
  if (value === null) return "n/a";

  return Number.isInteger(value) ? String(value) : value.toFixed(3);
};

const scopeOf = (run: number) => (run === 0 ? "artifact" : `run ${run}`);

const boundText = (bound: GateCheck["bound"]) => (bound === "atLeast" ? "at least" : "at most");

export const gateFailures = (checks: ReadonlyArray<GateCheck>) =>
  Array.filterMap(checks, (check) =>
    Option.liftPredicate(
      `${scopeOf(check.run)}: ${check.gate} is ${formatMetric(check.measured)}, needs ${boundText(check.bound)} ${formatMetric(check.threshold)}`,
      () => !check.passed,
    ),
  );
