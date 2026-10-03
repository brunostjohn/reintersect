import type {
  GroupingFailure,
  GroupingPass,
  GroupingPassReport,
  GroupingWorkspaceReport,
  StageTimings,
} from "#evals/slack/grouping/types";
import type { WorkspaceChannelCount } from "#evals/slack/workspace/types";
import { Array, Option, pipe, Struct } from "effect";
import { mean, percentile, sumOf } from "#evals/memory/runs/latency";
import { summarizeGroupingScores } from "#evals/slack/workspace/groupingScore";

const MEDIAN_RANK = 0.5;

const P95_RANK = 0.95;

const totalMs = (timings: StageTimings) =>
  timings.map + timings.naming + timings.escalation + timings.assemble;

const judgeSummary = (reports: ReadonlyArray<GroupingPassReport>) =>
  pipe(
    Array.filterMap(reports, (report) => Option.fromNullable(report.judge)),
    Option.liftPredicate(Array.isNonEmptyReadonlyArray),
    Option.map((judges) => {
      const circles = Array.flatMap(judges, (judge) => judge.circles);
      const verdicts = Array.filterMap(circles, (circle) => Option.fromNullable(circle.verdict));

      return {
        mean: mean(Array.map(verdicts, (verdict) => verdict.recognisable)),
        genericRate: mean(Array.map(verdicts, (verdict) => (verdict.generic ? 1 : 0))),
        judged: verdicts.length,
        unjudged: circles.length - verdicts.length,
        costUsd: sumOf(judges, (judge) => judge.costUsd),
      };
    }),
    Option.getOrNull,
  );

const stagePercentiles = (
  reports: ReadonlyArray<GroupingPassReport>,
  read: (timings: StageTimings) => number,
) => {
  const values = Array.map(reports, (report) => read(report.timingsMs));

  return { p50: percentile(values, MEDIAN_RANK), p95: percentile(values, P95_RANK) };
};

interface SummaryRowOptions {
  readonly size: WorkspaceChannelCount;
  readonly pass: GroupingPass;
  readonly workspaces: ReadonlyArray<GroupingWorkspaceReport>;
  readonly failures: ReadonlyArray<GroupingFailure>;
}

const summaryRow = ({ size, pass, workspaces, failures }: SummaryRowOptions) => {
  const sized = Array.filter(workspaces, (workspace) => workspace.size === size);
  const reports = pipe(
    sized,
    Array.flatMap((workspace) => workspace.passes),
    Array.filter((report) => report.pass === pass),
  );
  const failed = Array.filter(
    failures,
    (failure) => failure.size === size && failure.pass === pass,
  ).length;
  const scores = Array.map(reports, (report) => report.score);
  const means = Struct.omit(
    summarizeGroupingScores(scores),
    "workspaces",
    "everyChannelOnceRate",
    "generalConsistentRate",
  );
  const broken = Array.filter(
    scores,
    ({ coverage }) => !(coverage.everyChannelOnce && coverage.generalConsistent),
  ).length;
  const costs = Array.map(reports, (report) => Option.fromNullable(report.costUsd));

  return {
    size,
    pass,
    workspaces: reports.length,
    failures: failed,
    structuralFailures: failed + broken,
    ...means,
    goldCircles: mean(Array.map(scores, (score) => score.coverage.goldCircles)) ?? 0,
    sweepDays: mean(
      Array.filterMap(sized, (workspace) =>
        Option.map(Option.fromNullable(workspace.sweep), (sweep) => sweep.coveredDays),
      ),
    ),
    timingsMs: {
      map: stagePercentiles(reports, (timings) => timings.map),
      naming: stagePercentiles(reports, (timings) => timings.naming),
      escalation: stagePercentiles(reports, (timings) => timings.escalation),
      assemble: stagePercentiles(reports, (timings) => timings.assemble),
      total: stagePercentiles(reports, totalMs),
    },
    costUsd: sumOf(Array.getSomes(costs), (cost) => cost),
    costUnknown: Array.filter(costs, Option.isNone).length,
    judge: judgeSummary(reports),
  };
};

interface SummarizeGroupingRunOptions {
  readonly sizes: ReadonlyArray<WorkspaceChannelCount>;
  readonly passes: ReadonlyArray<GroupingPass>;
  readonly workspaces: ReadonlyArray<GroupingWorkspaceReport>;
  readonly failures: ReadonlyArray<GroupingFailure>;
}

export const summarizeGroupingRun = ({
  sizes,
  passes,
  workspaces,
  failures,
}: SummarizeGroupingRunOptions) =>
  Array.flatMap(sizes, (size) =>
    Array.map(passes, (pass) => summaryRow({ size, pass, workspaces, failures })),
  );
