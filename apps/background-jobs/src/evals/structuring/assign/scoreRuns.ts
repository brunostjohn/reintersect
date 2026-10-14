import type { ChatScript } from "@reintersect/chat-structuring/script";
import type { SimulationResult } from "@reintersect/chat-structuring/simulate";
import type { AssignPipeline, CorpusSelection } from "#evals/structuring/types";
import { Array } from "effect";
import {
  messageOutcomes,
  retrievalCount,
  summarizeOutcomes,
} from "#evals/structuring/assign/score";
import {
  PREDICTION_PASSES,
  predictionRows,
  retrievalRows,
} from "#evals/structuring/assign/streams";

export interface ScriptRun {
  readonly script: ChatScript;
  readonly result: SimulationResult;
}

export interface PipelineRuns {
  readonly pipeline: AssignPipeline;
  readonly runs: ReadonlyArray<ScriptRun>;
}

export const retrievalFileName = (pipeline: AssignPipeline) => `retrieval.${pipeline}.jsonl`;

export const scorePipelineRuns = ({ pipeline, runs }: PipelineRuns, selection: CorpusSelection) => {
  const scored = Array.map(runs, ({ script, result }) => {
    const outcomes = messageOutcomes(script, result);
    const retrieval = retrievalCount(script, result.batches);

    return { script, outcomes, retrieval, summary: summarizeOutcomes(outcomes, retrieval) };
  });

  return {
    pipeline,
    pooled: summarizeOutcomes(
      Array.flatMap(scored, ({ outcomes }) => outcomes),
      Array.reduce(scored, { eligible: 0, hits: 0 }, (sum, { retrieval }) => ({
        eligible: sum.eligible + retrieval.eligible,
        hits: sum.hits + retrieval.hits,
      })),
    ),
    perScript: Array.map(scored, ({ script, summary }) => ({ scriptId: script.id, summary })),
    violations: Array.reduce(runs, 0, (sum, { result }) => sum + result.violations),
    predictions: Array.map(PREDICTION_PASSES, (pass) => ({
      system: `${pipeline}:${pass}`,
      rows: Array.flatMap(runs, ({ script, result }) =>
        predictionRows({ selection, script, result, pipeline, pass }),
      ),
    })),
    retrieval: Array.flatMap(runs, ({ script, result }) =>
      retrievalRows({ selection, script, batches: result.batches }),
    ),
  };
};

export type PipelineReport = ReturnType<typeof scorePipelineRuns>;
