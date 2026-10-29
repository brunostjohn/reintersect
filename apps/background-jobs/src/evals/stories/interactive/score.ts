import type { InteractiveRequestReport } from "#evals/stories/interactive/outcome";
import { Array, Number, Option } from "effect";
import { adherenceScore } from "#evals/stories/interactive/adherence";
import { NOT_APPLICABLE } from "#evals/stories/interactive/outcome";
import { percentile, ratio } from "#evals/stories/metrics/partition";

export const INTERACTIVE_TTFT_TARGET_MS = 2500;

export const INTERACTIVE_SEGMENT_TARGET_MS = 10_000;

export const INTERACTIVE_STEER_TARGET_MS = 4000;

export const INFRASTRUCTURE_REASONS: ReadonlyArray<string> = [
  "model",
  "unavailable",
  "rejected",
  "invalid",
  "askRejected",
  "blockMissing",
];

const fraction = (numerator: number, denominator: number) =>
  Option.getOrNull(ratio(numerator, denominator));

const p = (values: ReadonlyArray<number>, share: number) =>
  Option.getOrNull(percentile(values, share));

const shareTrue = (values: ReadonlyArray<boolean | null>) => {
  const present = Array.filterMap(values, Option.fromNullable);

  return fraction(Array.filter(present, (value) => value).length, present.length);
};

const latencies = (reports: ReadonlyArray<InteractiveRequestReport>, pick: "ttftMs" | "totalMs") =>
  Array.filterMap(reports, (report) => Option.fromNullable(report[pick]));

export const isInfrastructureFailure = ({ reason }: InteractiveRequestReport) =>
  reason !== null && Array.contains(INFRASTRUCTURE_REASONS, reason);

export const scoreInteractive = (all: ReadonlyArray<InteractiveRequestReport>) => {
  const reports = Array.filter(all, ({ reason }) => reason !== NOT_APPLICABLE);
  const applied = Array.filter(reports, ({ outcome }) => outcome === "applied");
  const [agents, steers] = Array.partition(applied, ({ kind }) => kind !== "agent");
  const coverage = Array.filterMap(applied, ({ citationCoverage }) =>
    Option.fromNullable(citationCoverage),
  );
  const verdicts = Array.filterMap(applied, ({ adherence }) => Option.fromNullable(adherence));
  const judgeCosts = Array.filterMap(applied, ({ judgeCostUsd }) =>
    Option.fromNullable(judgeCostUsd),
  );

  return {
    requests: reports.length,
    notApplicable: all.length - reports.length,
    applied: applied.length,
    privateApplied: Array.filter(applied, ({ privateRun }) => privateRun).length,
    infrastructureFailures: Array.filter(reports, isInfrastructureFailure).length,
    emptyOrUnchanged: Array.filter(
      reports,
      ({ reason }) => reason === "empty" || reason === "unchanged",
    ).length,
    agentTtftP50Ms: p(latencies(agents, "ttftMs"), 0.5),
    agentTtftP95Ms: p(latencies(agents, "ttftMs"), 0.95),
    agentTotalP50Ms: p(latencies(agents, "totalMs"), 0.5),
    agentTotalP95Ms: p(latencies(agents, "totalMs"), 0.95),
    steerP50Ms: p(latencies(steers, "totalMs"), 0.5),
    steerP95Ms: p(latencies(steers, "totalMs"), 0.95),
    citationCoverage: Array.isNonEmptyReadonlyArray(coverage) ? Math.min(...coverage) : null,
    outsideUnchanged: shareTrue(Array.map(applied, ({ outsideUnchanged }) => outsideUnchanged)),
    fixedUnchanged: shareTrue(Array.map(applied, ({ fixedUnchanged }) => fixedUnchanged)),
    adherence: adherenceScore(verdicts),
    unjudged: Array.filter(applied, ({ unjudged }) => unjudged).length,
    judgeCostUsd: Array.isNonEmptyReadonlyArray(judgeCosts) ? Number.sumAll(judgeCosts) : null,
    leaks: Number.sumAll(Array.map(reports, ({ leaks }) => leaks.length)),
  };
};

export type InteractiveMetrics = ReturnType<typeof scoreInteractive>;
