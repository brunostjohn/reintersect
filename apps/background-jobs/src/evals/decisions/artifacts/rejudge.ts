import { Effect } from "effect";
import { readJsonFixture } from "#evals/corpus";
import { StoredExtractionRunSchema } from "#evals/decisions/artifacts/rescoreSupport";
import { readDecisionEvalGoldGraphs } from "#evals/decisions/extraction/fixtureBundles";
import { judgeCandidatesFrom, judgeDecisionCandidates } from "#evals/decisions/graph/judgeCorpus";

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
  const candidates = judgeCandidatesFrom(run.results, goldGraphs);
  const judged = yield* judgeDecisionCandidates(candidates);

  return {
    summary: {
      runPath,
      sourceExtractionPromptVersion:
        run.extractionPromptVersion ?? run.summary?.extractionPromptVersion ?? null,
      ...judged.summary,
    },
    results: judged.results,
  };
});
