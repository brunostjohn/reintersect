import type { CallMeter, MeteredCall } from "#evals/structuring/assign/meter";
import type { MlScoreOutcome } from "#evals/structuring/assign/mlScorer";
import type { AssignCorpus } from "#evals/structuring/assign/offline";
import type { AssignPipelineSpec } from "#evals/structuring/assign/pipelines";
import type { PipelineReport } from "#evals/structuring/assign/scoreRuns";
import type { AssignRunOptions } from "#evals/structuring/types";
import { Path } from "@effect/platform";
import { STRUCTURING_CONTRACT_VERSION } from "@reintersect/chat-structuring/contract";
import { RULES_VERSION } from "@reintersect/chat-structuring/rules";
import { SCORER_VERSION } from "@reintersect/chat-structuring/scorer";
import { simulate } from "@reintersect/chat-structuring/simulate";
import { Array, Console, DateTime, Effect, Option, Ref, Schema } from "effect";
import { makeEvalProgress } from "#evals/progress";
import {
  predictionFileName,
  suiteDirectory,
  timestampedName,
  writeJsonlFiles,
  writeRunArtifact,
} from "#evals/structuring/artifacts";
import { renderAssignHeadline } from "#evals/structuring/assign/headline";
import { meterSummary } from "#evals/structuring/assign/meter";
import { scoreWithMl } from "#evals/structuring/assign/mlScorer";
import { retrievalFileName, scorePipelineRuns } from "#evals/structuring/assign/scoreRuns";
import { goldStreams } from "#evals/structuring/assign/streams";

export class StructuringIntegrityError extends Schema.TaggedError<StructuringIntegrityError>()(
  "StructuringIntegrityError",
  { artifactPath: Schema.String, message: Schema.String },
) {}

export interface RunAssignOptions<E, R> {
  readonly options: AssignRunOptions;
  readonly corpus: AssignCorpus;
  readonly specs: Array.NonEmptyReadonlyArray<AssignPipelineSpec<E, R>>;
  readonly meter: Option.Option<CallMeter>;
}

const simulateSpec = <E, R>(corpus: AssignCorpus, spec: AssignPipelineSpec<E, R>) =>
  Effect.gen(function* () {
    const progress = yield* makeEvalProgress(
      `structuring assign ${spec.name}`,
      corpus.scripts.length,
    );

    const runs = yield* Effect.forEach(
      corpus.scripts,
      (script) =>
        simulate({
          script,
          place: spec.placerFor(script),
          retrieve: corpus.retrieve,
          config: spec.config,
        }).pipe(
          Effect.map((result) => ({ script, result })),
          Effect.tap(() => progress.step(script.id)),
        ),
      { concurrency: spec.concurrency },
    );

    return { pipeline: spec.name, runs };
  });

const runLabel = ({ pipeline, offline }: AssignRunOptions) =>
  offline && pipeline !== "frontier" ? `${pipeline}-offline` : pipeline;

interface ScoredPipeline {
  readonly report: PipelineReport;
  readonly ml: MlScoreOutcome;
  readonly usage: ReturnType<typeof meterSummary>;
  readonly paid: boolean;
}

const integrityProblems = (scored: ReadonlyArray<ScoredPipeline>) =>
  Array.flatMap(scored, ({ report, usage, paid }) => [
    ...(report.violations > 0
      ? [
          `${report.pipeline}: ${report.violations} placements touched messages outside their targets`,
        ]
      : []),
    ...(usage.failed > 0
      ? [`${report.pipeline}: ${usage.failed} of ${usage.calls} model calls failed`]
      : []),
    ...(paid && usage.calls === 0 ? [`${report.pipeline}: no model call was made`] : []),
  ]);

export const runAssign = Effect.fn("evals.structuring.assign.run")(function* <E, R>({
  options,
  corpus,
  specs,
  meter,
}: RunAssignOptions<E, R>) {
  const path = yield* Path.Path;

  const selection = { corpus: options.corpus, split: options.split };
  const simulated = yield* Effect.forEach(specs, (spec) => simulateSpec(corpus, spec));
  const reports = Array.map(simulated, (runs) => scorePipelineRuns(runs, selection));
  const name = yield* timestampedName(`${options.corpus}-${runLabel(options)}`);
  const directory = path.resolve(
    Option.getOrElse(options.out, () => `${suiteDirectory("assign")}/${name}`),
  );
  const calls = yield* Option.match(meter, {
    onNone: () => Effect.succeed<ReadonlyArray<MeteredCall>>([]),
    onSome: Ref.get,
  });

  yield* writeJsonlFiles({
    directory,
    files: [
      {
        name: "gold.jsonl",
        rows: Array.flatMap(corpus.scripts, (script) => goldStreams({ selection, script })),
      },
      ...Array.flatMap(reports, (report) => [
        { name: retrievalFileName(report.pipeline), rows: report.retrieval },
        ...Array.map(report.predictions, ({ system, rows }) => ({
          name: predictionFileName(system),
          rows,
        })),
      ]),
    ],
  });

  const scored = yield* Effect.forEach(Array.zip(reports, specs), ([report, spec]) =>
    scoreWithMl({
      directory: path.resolve(options.scorerDirectory),
      gold: path.join(directory, "gold.jsonl"),
      retrieval: path.join(directory, retrievalFileName(report.pipeline)),
      predictions: Array.map(report.predictions, ({ system }) => ({
        system,
        path: path.join(directory, predictionFileName(system)),
      })),
    }).pipe(
      Effect.map(
        (ml): ScoredPipeline => ({
          report,
          ml,
          paid: spec.paid,
          usage: meterSummary(Array.filter(calls, ({ pipeline }) => pipeline === spec.name)),
        }),
      ),
    ),
  );
  const createdAt = yield* DateTime.now;
  const artifactPath = yield* writeRunArtifact({
    directory,
    artifact: {
      mode: "structuring-assign-run",
      createdAt: DateTime.formatIso(createdAt),
      identity: {
        corpus: options.corpus,
        corpusVersion: corpus.version,
        ...(options.corpus === "irc" ? { split: options.split } : {}),
        contractVersion: STRUCTURING_CONTRACT_VERSION,
        rulesVersion: RULES_VERSION,
        scorerVersion: SCORER_VERSION,
        scorer: corpus.scorer.source,
        thresholds: corpus.scorer.thresholds,
        retrieval: "tfidf",
        scripts: corpus.scripts.length,
        ...(Array.isNonEmptyReadonlyArray(options.scripts)
          ? { scriptIds: Array.map(corpus.scripts, ({ id }) => id) }
          : {}),
        pipelines: Array.map(specs, ({ identity }) => identity),
      },
      pipelines: Array.map(scored, ({ report, ml, usage }) => ({
        pipeline: report.pipeline,
        integrity: { violations: report.violations, usage },
        metrics:
          ml._tag === "Scored"
            ? { authority: "ml-scorer", uv: ml.uv, systems: ml.systems }
            : { authority: "provisional", reason: ml.reason },
        provisional: { pooled: report.pooled, perScript: report.perScript },
      })),
    },
  });

  yield* Console.log(
    Array.join(
      Array.map(scored, ({ report, ml, usage }) =>
        renderAssignHeadline({
          options,
          corpusVersion: corpus.version,
          scorer: corpus.scorer.source,
          report,
          ml,
          usage,
          directory,
        }),
      ),
      "\n\n",
    ),
  );

  const problems = integrityProblems(scored);

  if (Array.isNonEmptyReadonlyArray(problems)) {
    return yield* new StructuringIntegrityError({
      artifactPath,
      message: Array.join(problems, "; "),
    });
  }

  return artifactPath;
});
