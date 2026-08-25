import { Effect } from "effect";
import { readJsonFixture } from "#evals/corpus";
import { StoredExtractionRunSchema } from "#evals/decisions/artifacts/rescoreSupport";
import { readDecisionEvalGoldGraphs } from "#evals/decisions/extraction/fixtureBundles";
import { classifyJudgeFixtures } from "#evals/decisions/graph/judgeClassification";
import { judgeDecisionCandidates } from "#evals/decisions/graph/judgeCorpus";

interface RejudgeExtractionRunOptions {
  runPath: string;
  directory: string;
}

export const rejudgeDecisionExtractionRun = Effect.fn("evals.decisions.rejudge")(function* ({
  runPath,
  directory,
}: RejudgeExtractionRunOptions) {
  const goldGraphs = yield* readDecisionEvalGoldGraphs(directory);
  const run = yield* readJsonFixture(runPath, StoredExtractionRunSchema);
  const classification = classifyJudgeFixtures({
    results: run.results,
    goldGraphs,
    expectedFixtureNames: run.selectedFixtureNames,
  });
  const judged = yield* judgeDecisionCandidates(classification);

  return {
    summary: {
      runPath,
      sourceExtractionPromptVersion:
        run.extractionPromptVersion ?? run.summary?.extractionPromptVersion ?? null,
      ...judged.summary,
    },
    results: judged.results,
    unscored: judged.unscored,
  };
});
