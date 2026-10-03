import type {
  GroupingArtifactHeader,
  GroupingCompareOptions,
  GroupingSummaryRow,
} from "#evals/slack/grouping/types";
import { Array, Effect, Either, Equivalence, HashMap, HashSet, Option, Schema } from "effect";
import { readJsonFixture } from "#evals/corpus";
import { renderColumns } from "#evals/slack/grouping/columns";
import { describeIdentity } from "#evals/slack/grouping/table";
import {
  GroupingArtifactHeaderSchema,
  GroupingJudgeIdentitySchema,
  GroupingStageStubsSchema,
  GroupingSweepBudgetsSchema,
} from "#evals/slack/grouping/types";

const COMPARED_METRICS: ReadonlyArray<
  readonly [string, (row: GroupingSummaryRow) => number | null]
> = [
  ["structural failures", (row) => row.structuralFailures],
  ["pairwise F1", (row) => row.pairwiseF1],
  ["pairwise precision", (row) => row.pairwisePrecision],
  ["pairwise recall", (row) => row.pairwiseRecall],
  ["ARI", (row) => row.ari],
  ["placement coverage", (row) => row.placementCoverage],
  ["inactive precision", (row) => row.inactivePrecision],
  ["inactive recall", (row) => row.inactiveRecall],
  ["fold precision", (row) => row.foldPrecision],
  ["fold recall", (row) => row.foldRecall],
  ["fold target accuracy", (row) => row.foldTargetAccuracy],
  ["bot feed precision", (row) => row.botFeedPrecision],
  ["bot feed recall", (row) => row.botFeedRecall],
  ["archived accuracy", (row) => row.archivedAccuracy],
  ["flag rate", (row) => row.flagRate],
  ["flag precision", (row) => row.flagPrecision],
  ["wrong and unflagged rate", (row) => row.wrongUnflaggedRate],
  ["circles", (row) => row.groups],
  ["gold circles", (row) => row.goldCircles],
  ["sweep coverage days", (row) => row.sweepDays],
  ["map p50 ms", (row) => row.timingsMs.map.p50],
  ["map p95 ms", (row) => row.timingsMs.map.p95],
  ["naming p50 ms", (row) => row.timingsMs.naming.p50],
  ["naming p95 ms", (row) => row.timingsMs.naming.p95],
  ["escalation p50 ms", (row) => row.timingsMs.escalation.p50],
  ["escalation p95 ms", (row) => row.timingsMs.escalation.p95],
  ["assemble p50 ms", (row) => row.timingsMs.assemble.p50],
  ["assemble p95 ms", (row) => row.timingsMs.assemble.p95],
  ["total p50 ms", (row) => row.timingsMs.total.p50],
  ["total p95 ms", (row) => row.timingsMs.total.p95],
  ["cost $", (row) => row.costUsd],
  ["judge mean 1-5", (row) => row.judge?.mean ?? null],
  ["generic name rate", (row) => row.judge?.genericRate ?? null],
  ["judged circles", (row) => row.judge?.judged ?? null],
  ["unjudged circles", (row) => row.judge?.unjudged ?? null],
  ["judge cost $", (row) => row.judge?.costUsd ?? null],
];

const sameNumbers = Array.getEquivalence(Equivalence.number);

const sameJudge = Schema.equivalence(GroupingJudgeIdentitySchema);

const sameStubs = Schema.equivalence(GroupingStageStubsSchema);

const sameSweepBudgets = Schema.equivalence(GroupingSweepBudgetsSchema);

const formatMetric = (value: number | null) => {
  if (value === null) return "n/a";

  return Number.isInteger(value) ? String(value) : value.toFixed(3);
};

const formatDelta = (before: number | null, after: number | null) => {
  if (before === null || after === null) return "n/a";

  const delta = after - before;

  return `${delta > 0 ? "+" : ""}${formatMetric(delta)}`;
};

const rowKey = (row: GroupingSummaryRow) => `${row.size} ${row.pass}`;

const corpusDifferences = (baseline: GroupingArtifactHeader, candidate: GroupingArtifactHeader) => {
  const left = baseline.identity;
  const right = candidate.identity;

  return Array.filterMap(
    [
      ["sizes", sameNumbers(left.sizes, right.sizes)],
      ["seeds", sameNumbers(left.seeds, right.seeds)],
      ["reveal", left.reveal === right.reveal],
      ["sweep budget", sameSweepBudgets(left.sweepBudgets, right.sweepBudgets)],
      ["probe", left.probe === right.probe],
      ["prompt version", left.promptVersion === right.promptVersion],
      ["corpus version", left.corpusVersion === right.corpusVersion],
      ["stubbed stages", sameStubs(left.stubs, right.stubs)],
      ["judge", left.judge === null || right.judge === null || sameJudge(left.judge, right.judge)],
    ] as const,
    ([name, same]) => Option.liftPredicate(name, () => !same),
  );
};

interface ComparedRowOptions {
  readonly key: string;
  readonly baseline: GroupingSummaryRow;
  readonly candidate: GroupingSummaryRow;
}

const comparedRow = ({ key, baseline, candidate }: ComparedRowOptions) => [
  "",
  `${key}  (baseline ${baseline.workspaces} workspaces, candidate ${candidate.workspaces})`,
  ...renderColumns([
    ["metric", "baseline", "candidate", "delta"],
    ...Array.map(COMPARED_METRICS, ([label, read]) => [
      label,
      formatMetric(read(baseline)),
      formatMetric(read(candidate)),
      formatDelta(read(baseline), read(candidate)),
    ]),
  ]),
];

interface RenderComparisonOptions {
  readonly baselinePath: string;
  readonly baseline: GroupingArtifactHeader;
  readonly candidatePath: string;
  readonly candidate: GroupingArtifactHeader;
}

export const renderGroupingComparison = ({
  baselinePath,
  baseline,
  candidatePath,
  candidate,
}: RenderComparisonOptions) => {
  const candidateRows = HashMap.fromIterable(
    Array.map(candidate.summary, (row) => [rowKey(row), row] as const),
  );
  const differences = corpusDifferences(baseline, candidate);
  const baselineKeys = HashSet.fromIterable(Array.map(baseline.summary, rowKey));
  const [baselineOnly, matched] = Array.partitionMap(baseline.summary, (row) =>
    Option.match(HashMap.get(candidateRows, rowKey(row)), {
      onNone: () => Either.left(rowKey(row)),
      onSome: (match) => Either.right({ key: rowKey(row), baseline: row, candidate: match }),
    }),
  );
  const candidateOnly = Array.filter(
    Array.map(candidate.summary, rowKey),
    (key) => !HashSet.has(baselineKeys, key),
  );

  return Array.join(
    [
      `baseline   ${baselinePath}  ${describeIdentity(baseline.identity)}`,
      `candidate  ${candidatePath}  ${describeIdentity(candidate.identity)}`,
      ...Array.map(
        Option.toArray(Option.liftPredicate(differences, Array.isNonEmptyReadonlyArray)),
        (names) =>
          `warning: the runs differ in ${Array.join(names, ", ")}; read the deltas as two configurations, not one change`,
      ),
      ...Array.flatMap(matched, comparedRow),
      ...Array.map(baselineOnly, (key) => `only in the baseline: ${key}`),
      ...Array.map(candidateOnly, (key) => `only in the candidate: ${key}`),
    ],
    "\n",
  );
};

export const compareGroupingArtifacts = Effect.fn("evals.slack.grouping.compare")(function* ({
  baseline,
  candidate,
}: GroupingCompareOptions) {
  const [left, right] = yield* Effect.all([
    readJsonFixture(baseline, GroupingArtifactHeaderSchema),
    readJsonFixture(candidate, GroupingArtifactHeaderSchema),
  ]);

  return renderGroupingComparison({
    baselinePath: baseline,
    baseline: left,
    candidatePath: candidate,
    candidate: right,
  });
});
