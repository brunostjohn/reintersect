import type { ChatScript } from "@reintersect/chat-structuring/script";
import type { MlScoreOutcome } from "#evals/structuring/assign/mlScorer";
import type { PipelineRuns } from "#evals/structuring/assign/scoreRuns";
import type { CorpusSelection } from "#evals/structuring/types";
import { Path } from "@effect/platform";
import { Array, Effect } from "effect";
import { predictionFileName, writeJsonlFiles } from "#evals/structuring/artifacts";
import { scoreWithMl } from "#evals/structuring/assign/mlScorer";
import { retrievalFileName, scorePipelineRuns } from "#evals/structuring/assign/scoreRuns";
import { goldStreams } from "#evals/structuring/assign/streams";

export const GOLD_FILE = "gold.jsonl";

export interface WriteGoldOptions {
  readonly directory: string;
  readonly selection: CorpusSelection;
  readonly scripts: ReadonlyArray<ChatScript>;
}

export const writeGold = ({ directory, selection, scripts }: WriteGoldOptions) =>
  writeJsonlFiles({
    directory,
    files: [
      {
        name: GOLD_FILE,
        rows: Array.flatMap(scripts, (script) => goldStreams({ selection, script })),
      },
    ],
  });

export interface ScorePipelineOptions {
  readonly directory: string;
  readonly selection: CorpusSelection;
  readonly scorerDirectory: string;
  readonly runs: PipelineRuns;
}

export const scorePipeline = Effect.fn("evals.structuring.assign.scorePipeline")(function* ({
  directory,
  selection,
  scorerDirectory,
  runs,
}: ScorePipelineOptions) {
  const path = yield* Path.Path;

  const report = scorePipelineRuns(runs, selection);

  yield* writeJsonlFiles({
    directory,
    files: [
      { name: retrievalFileName(report.pipeline), rows: report.retrieval },
      ...Array.map(report.predictions, ({ system, rows }) => ({
        name: predictionFileName(system),
        rows,
      })),
    ],
  });

  const ml = yield* scoreWithMl({
    directory: path.resolve(scorerDirectory),
    gold: path.join(directory, GOLD_FILE),
    retrieval: path.join(directory, retrievalFileName(report.pipeline)),
    predictions: Array.map(report.predictions, ({ system }) => ({
      system,
      path: path.join(directory, predictionFileName(system)),
    })),
  });

  return { report, ml };
});

export const artifactMetrics = (ml: MlScoreOutcome) =>
  ml._tag === "Scored"
    ? { authority: "ml-scorer" as const, uv: ml.uv, systems: ml.systems }
    : { authority: "provisional" as const, reason: ml.reason };
