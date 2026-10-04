import type {
  MatchingArtifactHeader,
  MatchingCompareOptions,
  RunMetrics,
} from "#evals/chatImport/memberMatching/types";
import { Array, Effect, Equivalence, Number, Option, pipe, Record } from "effect";
import { formatMetric } from "#evals/chatImport/memberMatching/gates";
import { ratio } from "#evals/chatImport/memberMatching/score";
import { describeIdentity, totalCostUsd } from "#evals/chatImport/memberMatching/table";
import { MatchingArtifactHeaderSchema } from "#evals/chatImport/memberMatching/types";
import { readJsonFixture } from "#evals/corpus";
import { renderColumns } from "#evals/slack/grouping/columns";

type Reader = (runs: ReadonlyArray<RunMetrics>) => number | null;

const mean = (values: ReadonlyArray<number | null>) => {
  const present = Array.filterMap(values, Option.fromNullable);

  return Array.isNonEmptyReadonlyArray(present) ? Number.sumAll(present) / present.length : null;
};

const meanOf =
  (read: (row: RunMetrics) => number | null): Reader =>
  (runs) =>
    mean(Array.map(runs, read));

const minOf =
  (read: (row: RunMetrics) => number | null): Reader =>
  (runs) => {
    const present = Array.filterMap(runs, (row) => Option.fromNullable(read(row)));

    return Array.isNonEmptyReadonlyArray(present) ? Math.min(...present) : null;
  };

const sumOf =
  (read: (row: RunMetrics) => number): Reader =>
  (runs) =>
    Number.sumAll(Array.map(runs, read));

const COMPARED_METRICS: ReadonlyArray<readonly [string, Reader]> = [
  ["precision mean", meanOf((row) => row.high?.precision ?? null)],
  ["precision min", minOf((row) => row.high?.precision ?? null)],
  ["recall mean", meanOf((row) => row.high?.recall ?? null)],
  ["false positives", sumOf((row) => row.high?.falsePositives ?? 0)],
  ["precision@medium mean", meanOf((row) => row.medium?.precision ?? null)],
  ["recall@medium mean", meanOf((row) => row.medium?.recall ?? null)],
  ["false positives@medium", sumOf((row) => row.medium?.falsePositives ?? 0)],
  ["shortlist recall", meanOf((row) => row.shortlistRecall)],
  ["model calls per run", meanOf((row) => row.shortlisted)],
  ["llm answers", sumOf((row) => row.calls.llm)],
  ["jev answers", sumOf((row) => row.calls.jev)],
  ["jev fallbacks", sumOf((row) => row.calls.jevFallbacks)],
  ["unanswered", sumOf((row) => row.calls.unanswered)],
  ["invalid answers", sumOf((row) => row.calls.invalid)],
  ["cost $ per run", meanOf(totalCostUsd)],
  ["seconds per run", meanOf((row) => row.durationMs / 1000)],
];

const categorySummary = ({ identity, runs }: MatchingArtifactHeader) =>
  pipe(
    Array.flatMap(runs, (row) => row.categories),
    Array.groupBy((metrics) => metrics.category),
    Record.map((metrics) => {
      const sum = (read: (entry: (typeof metrics)[number]) => number) =>
        Number.sumAll(Array.map(metrics, read));
      const matchable = sum((entry) => entry.matchable);
      const correct = sum((entry) => entry.high.correct);

      return {
        shortlistRecall: ratio(
          sum((entry) => (entry.shortlistRecall ?? 0) * entry.matchable),
          matchable,
        ),
        precision: identity.offline
          ? null
          : ratio(
              correct,
              sum((entry) => entry.high.suggestions),
            ),
        recall: identity.offline ? null : ratio(correct, matchable),
      };
    }),
  );

const formatDelta = (before: number | null, after: number | null) => {
  if (before === null || after === null) return "n/a";

  const delta = after - before;

  return `${delta > 0 ? "+" : ""}${formatMetric(delta)}`;
};

const sameStrings = Array.getEquivalence(Equivalence.string);

const identityDifferences = (baseline: MatchingArtifactHeader, candidate: MatchingArtifactHeader) =>
  Array.filterMap(
    [
      ["corpus version", baseline.identity.corpusVersion === candidate.identity.corpusVersion],
      ["prompt version", baseline.identity.promptVersion === candidate.identity.promptVersion],
      [
        "jev questions version",
        baseline.identity.jevQuestionsVersion === candidate.identity.jevQuestionsVersion,
      ],
      ["mode", baseline.identity.offline === candidate.identity.offline],
      ["floor", baseline.identity.floor === candidate.identity.floor],
      ["runs", baseline.identity.runs === candidate.identity.runs],
      ["seed", baseline.identity.seed === candidate.identity.seed],
      ["categories", sameStrings(baseline.identity.categories, candidate.identity.categories)],
    ] as const,
    ([name, same]) => Option.liftPredicate(name, () => !same),
  );

interface RenderComparisonOptions {
  readonly baselinePath: string;
  readonly baseline: MatchingArtifactHeader;
  readonly candidatePath: string;
  readonly candidate: MatchingArtifactHeader;
}

export const renderMatchingComparison = ({
  baselinePath,
  baseline,
  candidatePath,
  candidate,
}: RenderComparisonOptions) => {
  const differences = identityDifferences(baseline, candidate);
  const baselineCategories = categorySummary(baseline);
  const candidateCategories = categorySummary(candidate);

  return Array.join(
    [
      `baseline   ${baselinePath}  ${describeIdentity(baseline.identity)}`,
      `candidate  ${candidatePath}  ${describeIdentity(candidate.identity)}`,
      ...(Array.isNonEmptyReadonlyArray(differences)
        ? [
            `warning: the runs differ in ${Array.join(differences, ", ")}; read the deltas as two configurations, not one change`,
          ]
        : []),
      "",
      ...renderColumns([
        ["metric", "baseline", "candidate", "delta"],
        ...Array.map(COMPARED_METRICS, ([label, read]) => [
          label,
          formatMetric(read(baseline.runs)),
          formatMetric(read(candidate.runs)),
          formatDelta(read(baseline.runs), read(candidate.runs)),
        ]),
      ]),
      "",
      ...renderColumns([
        [
          "category",
          "shortlist recall before",
          "after",
          "delta",
          "precision before",
          "after",
          "delta",
          "recall before",
          "after",
          "delta",
        ],
        ...Array.map(Record.toEntries(candidateCategories), ([category, after]) => {
          const before = Option.getOrNull(Record.get(baselineCategories, category));

          return [
            category,
            formatMetric(before?.shortlistRecall ?? null),
            formatMetric(after.shortlistRecall),
            formatDelta(before?.shortlistRecall ?? null, after.shortlistRecall),
            formatMetric(before?.precision ?? null),
            formatMetric(after.precision),
            formatDelta(before?.precision ?? null, after.precision),
            formatMetric(before?.recall ?? null),
            formatMetric(after.recall),
            formatDelta(before?.recall ?? null, after.recall),
          ];
        }),
      ]),
    ],
    "\n",
  );
};

export const compareMatchingArtifacts = Effect.fn("evals.chatImport.matching.compare")(function* ({
  baseline,
  candidate,
}: MatchingCompareOptions) {
  const [left, right] = yield* Effect.all([
    readJsonFixture(baseline, MatchingArtifactHeaderSchema),
    readJsonFixture(candidate, MatchingArtifactHeaderSchema),
  ]);

  return renderMatchingComparison({
    baselinePath: baseline,
    baseline: left,
    candidatePath: candidate,
    candidate: right,
  });
});
