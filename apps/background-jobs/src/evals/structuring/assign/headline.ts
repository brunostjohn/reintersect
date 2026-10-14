import type { MeterSummary } from "#evals/structuring/assign/meter";
import type { MlScored, MlScoreOutcome } from "#evals/structuring/assign/mlScorer";
import type { AssignSummary } from "#evals/structuring/assign/score";
import type { PipelineReport } from "#evals/structuring/assign/scoreRuns";
import type { AssignPipeline, AssignRunOptions } from "#evals/structuring/types";
import { Array, Match, Option } from "effect";
import { predictionFileName } from "#evals/structuring/artifacts";
import { frontierGates, renderGates } from "#evals/structuring/assign/gates";
import { allGroup } from "#evals/structuring/assign/mlScorer";
import { retrievalFileName } from "#evals/structuring/assign/scoreRuns";
import {
  REFERENCE_GATES,
  renderAssignReport,
  renderMlTable,
  renderParity,
} from "#evals/structuring/report";

const percent = (value: number | null | undefined) =>
  value === null || value === undefined ? "-" : (100 * value).toFixed(2);

export interface HeadlineOptions {
  readonly title: string;
  readonly pipeline: AssignPipeline;
  readonly ml: MlScoreOutcome;
  readonly pooled: AssignSummary;
  readonly perScript: ReadonlyArray<{ readonly scriptId: string; readonly summary: AssignSummary }>;
  readonly parity: boolean;
  readonly notes: ReadonlyArray<string>;
}

const provisionalTable = ({ pooled, perScript }: HeadlineOptions, title: string) =>
  renderAssignReport({ title, pooled, perScript, notes: [] });

const scoredLines = (options: HeadlineOptions, { uv, systems }: MlScored) => {
  const headline = `${options.pipeline}:final`;
  const rows = Array.filterMap(systems, ({ system, report }) =>
    Option.map(allGroup(report), (group) => ({ system, group })),
  );
  const final = Array.findFirst(rows, ({ system }) => system === headline);

  return [
    `headline metrics: ML scorer (thingey score, ${uv}); in-repo metrics are not the authority`,
    ...Option.toArray(
      Option.map(
        final,
        ({ group }) =>
          `headline ${headline}: exact-match F1 ${percent(group.exact?.f1)}, resumption accuracy ${percent(group.resumption?.accuracy)} (${group.resumption?.messages ?? 0} messages), R@6 dormant ${percent(group.retrieval?.recallAt6Dormant)} (${group.retrieval?.dormantHits ?? 0} of ${group.retrieval?.dormantCases ?? 0} dormant cases, ${group.retrieval?.liveResumptions ?? 0} live resumptions)`,
      ),
    ),
    ...renderMlTable(rows),
    ...(options.parity
      ? [
          "",
          "parity: ML scorer against the in-repo metrics",
          ...Option.match(final, {
            onNone: () => [`no ${headline} row from the ML scorer`],
            onSome: ({ group }) =>
              renderParity({ system: headline, ml: group, local: options.pooled }),
          }),
          "",
          provisionalTable(options, "in-repo metrics per script (provisional)"),
        ]
      : []),
  ];
};

export const renderHeadline = (options: HeadlineOptions) =>
  Array.join(
    [
      options.title,
      ...Match.value(options.ml).pipe(
        Match.tagsExhaustive({
          Scored: (scored) => scoredLines(options, scored),
          Unavailable: ({ reason }) => [
            provisionalTable(
              options,
              `provisional (in-repo metrics, ML scorer unavailable: ${reason})`,
            ),
            ...(options.parity
              ? ["--parity needs the ML scorer; showing in-repo metrics only"]
              : []),
          ],
        }),
      ),
      ...options.notes,
      ...REFERENCE_GATES,
    ],
    "\n",
  );

export interface AssignHeadlineOptions {
  readonly options: AssignRunOptions;
  readonly corpusVersion: string;
  readonly scorer: string;
  readonly report: PipelineReport;
  readonly ml: MlScoreOutcome;
  readonly usage: MeterSummary;
  readonly directory: string;
}

const describePipeline = ({ options, report, scorer }: AssignHeadlineOptions) => {
  if (report.pipeline === "frontier") return "frontier (production assign route)";
  if (options.offline) return `cascade tiers 0+1 offline (TF-IDF), scorer ${scorer}`;

  return `cascade tiers 0+1 (TF-IDF) and tier 2, scorer ${scorer}`;
};

const usageLine = ({ usage }: AssignHeadlineOptions) =>
  `model calls: ${usage.calls} (${usage.failed} failed, ${usage.unpriced} unpriced, ${usage.fallbacks} on a fallback route), cost $${usage.costUsd.toFixed(4)}, latency p50 ${usage.latency.p50Ms ?? "-"} ms, p95 ${usage.latency.p95Ms ?? "-"} ms`;

export const renderAssignHeadline = (headline: AssignHeadlineOptions) => {
  const { options, corpusVersion, report, ml, directory } = headline;

  return renderHeadline({
    title: `structuring assign, ${describePipeline(headline)}, ${options.corpus} ${corpusVersion}`,
    pipeline: report.pipeline,
    ml,
    pooled: report.pooled,
    perScript: report.perScript,
    parity: options.parity,
    notes: [
      `integrity: ${report.violations} placements outside their targets`,
      ...(headline.usage.calls > 0 ? [usageLine(headline)] : []),
      ...(report.pipeline === "frontier"
        ? renderGates(
            frontierGates({
              corpus: options.corpus,
              pooled: report.pooled,
              ml,
              violations: report.violations,
            }),
          )
        : []),
      `files: ${directory}/{run.json,gold.jsonl,${retrievalFileName(report.pipeline)},${Array.join(
        Array.map(report.predictions, ({ system }) => predictionFileName(system)),
        ",",
      )}}`,
    ],
  });
};
