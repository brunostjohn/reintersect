import type { DecisionEvalFixture } from "#evals/decisions/extraction/types";
import { Array, Effect, Option } from "effect";
import { evaluateDecisionCompositionCorpus } from "#evals/decisions/composition/corpus";
import {
  executeDecisionExtractionFixtures,
  summarizeDecisionExtractionResults,
} from "#evals/decisions/extraction/corpus";
import {
  decisionEvalGoldGraphs,
  readDecisionEvalFixtures,
} from "#evals/decisions/extraction/fixtureBundles";
import { classifyJudgeFixtures } from "#evals/decisions/graph/judgeClassification";
import { executeJudgeCandidates } from "#evals/decisions/graph/judgeCorpus";
import { makeEvalModelCallBudget } from "#evals/decisions/runs/modelCallBudget";
import { executePipelinedDecisionRuns } from "#evals/decisions/runs/multiRunExecution";
import {
  type JudgedRun,
  summarizeCompositionCorpusRuns,
  summarizeExtractionCorpusRuns,
} from "#evals/decisions/runs/multiRunSummary";

interface MultiRunOptions {
  directory: string;
  runs: number;
  graded?: boolean;
}

export interface DecisionExtractionFixtureRunsOptions {
  readonly fixtures: ReadonlyArray<DecisionEvalFixture>;
  readonly runs: number;
  readonly graded?: boolean;
}

export const evaluateDecisionExtractionFixtureRuns = Effect.fn(
  "evals.decisions.extraction.fixtureRuns",
)(function* ({ fixtures, runs, graded = false }: DecisionExtractionFixtureRunsOptions) {
  const decisionFixtures = fixtures;
  const budget = yield* makeEvalModelCallBudget();
  const goldGraphs = decisionEvalGoldGraphs(decisionFixtures);
  const execution = yield* executePipelinedDecisionRuns({
    runs,
    extract: (run) =>
      executeDecisionExtractionFixtures({
        fixtures: decisionFixtures,
        budget,
        progressScope: `run ${run} extract`,
      }).pipe(
        Effect.map((results) => ({
          summary: summarizeDecisionExtractionResults(results),
          results,
        })),
      ),
    judge: graded
      ? (run, corpus) =>
          executeJudgeCandidates({
            classification: classifyJudgeFixtures({ results: corpus.results, goldGraphs }),
            budget,
            progressScope: `run ${run} judge`,
          }).pipe(
            Effect.map((judged) => ({
              run,
              ...judged.summary,
              results: judged.results,
              unscoredFixtures: judged.unscored,
              failedJudgeFixtures: Array.filterMap(judged.results, (result) => {
                if (result.status !== "judgeFailed") {
                  return Option.none();
                }

                return Option.some({ fixture: result.fixture, error: result.error });
              }),
            })),
          )
      : undefined,
  });
  const corpusRuns = Array.map(execution.extractionRuns, ({ run, result }) => ({
    run,
    ...result,
  }));
  const gradedRuns = Array.filterMap(execution.judgeRuns, (run) =>
    run.status === "completed" ? Option.some(run.result) : Option.none<JudgedRun>(),
  );
  const summary = summarizeExtractionCorpusRuns(runs, corpusRuns, gradedRuns);

  return {
    ...summary,
    summary: {
      ...summary.summary,
      judgeRunFailures: Array.filter(execution.judgeRuns, (run) => run.status === "failed").length,
    },
    judgeRuns: execution.judgeRuns,
  };
});

export const evaluateDecisionExtractionCorpusRuns = Effect.fn(
  "evals.decisions.extraction.multiRun",
)(function* ({ directory, runs, graded = false }: MultiRunOptions) {
  const fixtures = yield* readDecisionEvalFixtures(directory);

  return yield* evaluateDecisionExtractionFixtureRuns({ fixtures, runs, graded });
});

export const evaluateDecisionCompositionCorpusRuns = Effect.fn(
  "evals.decisions.composition.multiRun",
)(function* ({ directory, runs }: MultiRunOptions) {
  const corpusRuns = yield* Effect.forEach(Array.range(1, runs), (run) =>
    evaluateDecisionCompositionCorpus(directory).pipe(Effect.map((corpus) => ({ run, ...corpus }))),
  );

  return summarizeCompositionCorpusRuns(runs, corpusRuns);
});
