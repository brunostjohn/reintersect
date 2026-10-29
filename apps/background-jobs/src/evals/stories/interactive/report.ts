import type { InteractiveRequestReport } from "#evals/stories/interactive/outcome";
import type { StoryGateRule, StoryRunIdentity } from "#evals/stories/runs/types";
import { Array, Option } from "effect";
import { isInfrastructureFailure, scoreInteractive } from "#evals/stories/interactive/score";
import { checkStoryGates, summarizeStoryCalls } from "#evals/stories/runs/gates";

export const INTERACTIVE_INVARIANT_GATES: ReadonlyArray<StoryGateRule> = [
  { gate: "canary leaks", metric: "leaks", bound: "atMost", threshold: 0 },
  {
    gate: "text outside the selection unchanged",
    metric: "outsideUnchanged",
    bound: "atLeast",
    threshold: 1,
  },
  { gate: "fixed runs unchanged", metric: "fixedUnchanged", bound: "atLeast", threshold: 1 },
  { gate: "private requests applied", metric: "privateApplied", bound: "atLeast", threshold: 1 },
];

export const INTERACTIVE_LIVE_GATES: ReadonlyArray<StoryGateRule> = [
  ...INTERACTIVE_INVARIANT_GATES,
  { gate: "citation coverage", metric: "citationCoverage", bound: "atLeast", threshold: 1 },
  { gate: "failed requests", metric: "failedCalls", bound: "atMost", threshold: 0 },
  { gate: "fallback answers", metric: "fallbackCalls", bound: "atMost", threshold: 0 },
  { gate: "unjudged requests", metric: "unjudged", bound: "atMost", threshold: 0 },
];

const PERCENT = 100;

const callOf = (expectedModel: string, report: InteractiveRequestReport) =>
  Option.match(Option.fromNullable(report.model), {
    onNone: () =>
      Option.liftPredicate(
        { model: expectedModel, latencyMs: 0, costUsd: null, failed: true },
        () => isInfrastructureFailure(report),
      ),
    onSome: (model) =>
      Option.some({
        model,
        latencyMs: report.totalMs ?? 0,
        costUsd: report.costUsd,
        failed: isInfrastructureFailure(report),
      }),
  });

export interface InteractiveArtifactOptions {
  readonly identity: StoryRunIdentity;
  readonly reports: ReadonlyArray<InteractiveRequestReport>;
  readonly gates: ReadonlyArray<StoryGateRule>;
  readonly createdAt: string;
}

export const interactiveRunArtifact = ({
  identity,
  reports,
  gates,
  createdAt,
}: InteractiveArtifactOptions) => {
  const callSummary = summarizeStoryCalls({
    calls: Array.filterMap(reports, (report) => callOf(identity.model, report)),
    expectedModel: identity.model,
  });
  const leaks = Array.flatMap(reports, (report) => report.leaks);
  const metrics = {
    ...scoreInteractive(reports),
    leaks: leaks.length,
    failedCalls: callSummary.failedCalls,
    fallbackCalls: callSummary.fallbackCalls,
  };

  return {
    kind: "stories-run" as const,
    createdAt,
    identity,
    summary: {
      primaryLabel: "steer and /agent adherence x100",
      primary: metrics.adherence === null ? null : metrics.adherence * PERCENT,
      primaryWorst: metrics.adherence === null ? null : metrics.adherence * PERCENT,
      ...callSummary,
      metrics,
    },
    gates: checkStoryGates(gates, metrics),
    leaks,
    reports,
  };
};

const yes = (value: boolean | null) =>
  Option.match(Option.fromNullable(value), {
    onNone: () => "n/a",
    onSome: (held) => (held ? "yes" : "NO"),
  });

export const interactiveReportLines = (reports: ReadonlyArray<InteractiveRequestReport>) => [
  "request                                   outcome  mode   ms     cover outside fixed adhere",
  ...Array.map(reports, (report) =>
    Array.join(
      [
        report.id.padEnd(41),
        (report.reason ?? report.outcome).padEnd(8),
        (report.mode ?? "n/a").padEnd(6),
        String(report.totalMs ?? "n/a").padEnd(6),
        (report.citationCoverage === null ? "n/a" : report.citationCoverage.toFixed(2)).padEnd(5),
        yes(report.outsideUnchanged).padEnd(7),
        yes(report.fixedUnchanged).padEnd(5),
        report.adherence ?? "n/a",
      ],
      " ",
    ),
  ),
];
