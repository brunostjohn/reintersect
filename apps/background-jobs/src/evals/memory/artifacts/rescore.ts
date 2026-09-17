import type { StoredMemoryJudgeResult } from "#evals/memory/artifacts/storedRun";
import type { ProducedMemoryView } from "#evals/memory/extraction/assertionSupport";
import type { MemoryEvalFixture } from "#evals/memory/extraction/types";
import type { MemoryJudgeScore } from "#evals/memory/judge/gold";
import { EXTRACTION_PROMPT_VERSION } from "@reintersect/agent-memory";
import { Array, Effect, Option } from "effect";
import { readJsonFixture } from "#evals/corpus";
import { replayStoredFixture } from "#evals/memory/artifacts/replay";
import {
  duplicateFixtureNames,
  findStoredResult,
  firstDefined,
  StoredMemoryJudgeRunSchema,
  StoredMemoryRunSchema,
} from "#evals/memory/artifacts/storedRun";
import { summarizeMemoryExtractionResults } from "#evals/memory/extraction/corpus";
import { readMemoryEvalFixtures } from "#evals/memory/extraction/fixtureBundles";
import {
  memoryJudgeIssues,
  requiredGoldMemories,
  scoreMemoryJudge,
} from "#evals/memory/judge/gold";
import { mean } from "#evals/memory/runs/latency";

type RescoredJudge =
  | { readonly status: "scored"; readonly score: MemoryJudgeScore }
  | { readonly status: "stale"; readonly issues: ReadonlyArray<string> }
  | { readonly status: "unjudged"; readonly reason: string };

interface RescoreJudgeOptions {
  readonly fixture: MemoryEvalFixture;
  readonly stored: StoredMemoryJudgeResult | null;
  readonly produced: ReadonlyArray<ProducedMemoryView>;
  readonly duplicated: boolean;
}

const rescoreJudge = ({
  fixture,
  stored,
  produced,
  duplicated,
}: RescoreJudgeOptions): RescoredJudge => {
  if (duplicated) {
    return { status: "stale", issues: ["the judge artifact holds more than one result"] };
  }
  if (stored === null) {
    return { status: "unjudged", reason: "no stored semantic verdict" };
  }
  if (stored.status !== "scored" || stored.verdicts === undefined) {
    return {
      status: "unjudged",
      reason: stored.error ?? stored.reason ?? `stored verdict is ${stored.status}`,
    };
  }

  const issues = memoryJudgeIssues({
    gold: fixture.gold,
    producedCount: produced.length,
    matches: stored.verdicts.matches,
    extras: stored.verdicts.extras,
  });

  return Array.isNonEmptyReadonlyArray(issues)
    ? { status: "stale", issues }
    : {
        status: "scored",
        score: scoreMemoryJudge({
          gold: fixture.gold,
          producedCount: produced.length,
          matches: stored.verdicts.matches,
          extras: stored.verdicts.extras,
        }),
      };
};

export interface RescoreMemoryRunOptions {
  readonly runPath: string;
  readonly judgePath: string;
  readonly directory: string;
}

export const rescoreMemoryExtractionRun = Effect.fn("evals.memory.rescore")(function* ({
  runPath,
  judgePath,
  directory,
}: RescoreMemoryRunOptions) {
  const fixtures = yield* readMemoryEvalFixtures(directory);
  const run = yield* readJsonFixture(runPath, StoredMemoryRunSchema);
  const judge = yield* readJsonFixture(judgePath, StoredMemoryJudgeRunSchema);
  const runDuplicates = duplicateFixtureNames(run.results);
  const judgeDuplicates = duplicateFixtureNames(judge.results);
  const results = Array.map(fixtures, (fixture) => {
    const replayed = replayStoredFixture({
      fixture,
      stored: Option.getOrNull(findStoredResult(run.results, fixture.name)),
      duplicated: Array.contains(runDuplicates, fixture.name),
    });
    const judged =
      replayed.status === "completed"
        ? rescoreJudge({
            fixture,
            stored: Option.getOrNull(findStoredResult(judge.results, fixture.name)),
            produced: replayed.produced ?? [],
            duplicated: Array.contains(judgeDuplicates, fixture.name),
          })
        : ({ status: "unjudged", reason: "the stored wire does not replay" } as const);

    return { ...replayed, judge: judged };
  });
  const scored = Array.flatMap(results, (result) =>
    result.judge.status === "scored" ? [result.judge.score] : [],
  );
  const expectedGold = Array.reduce(
    fixtures,
    0,
    (total, fixture) => total + requiredGoldMemories(fixture.gold).length,
  );
  const credited = Array.reduce(
    scored,
    0,
    (total, score) => total + score.equivalent + score.partial / 2,
  );
  const meanOf = (read: (score: MemoryJudgeScore) => number) => mean(Array.map(scored, read)) ?? 0;

  return {
    mode: "rescore" as const,
    sourceRunPath: runPath,
    sourceJudgePath: judgePath,
    sourceExtractionPromptVersion: firstDefined([run.summary?.extractionPromptVersion]),
    sourceExtractionModel: firstDefined([
      run.summary?.extractionModel,
      ...Array.map(run.results, (result) => result.model),
    ]),
    sourceJudgeModel: firstDefined([
      judge.summary?.judgeModel,
      ...Array.map(judge.results, (result) => result.judgeModel),
    ]),
    sourceJudgePromptVersion: firstDefined([
      judge.summary?.judgePromptVersion,
      ...Array.map(judge.results, (result) => result.judgePromptVersion),
    ]),
    alignmentBasis: "stored semantic verdicts; not revalidated",
    diagnostic: {
      modelCalls: 0 as const,
      validatesCurrentScorers: true as const,
      semanticAlignmentsRevalidated: false as const,
    },
    currentExtractionPromptVersion: EXTRACTION_PROMPT_VERSION,
    fixtureMismatches: {
      duplicateInRun: runDuplicates,
      duplicateInJudge: judgeDuplicates,
      missingFromJudge: Array.flatMap(results, (result) =>
        result.judge.status === "unjudged" ? [result.fixture] : [],
      ),
      staleFixtures: Array.flatMap(results, (result) =>
        result.judge.status === "stale" ? [result.fixture] : [],
      ),
    },
    summary: {
      ...summarizeMemoryExtractionResults(results),
      judge: {
        expectedGoldMemories: expectedGold,
        scoredFixtures: scored.length,
        staleFixtures: Array.filter(results, (result) => result.judge.status === "stale").length,
        unjudgedFixtures: Array.filter(results, (result) => result.judge.status === "unjudged")
          .length,
        recall: expectedGold === 0 ? 0 : credited / expectedGold,
        judgedRecall: meanOf((score) => score.recall),
        judgedPrecision: meanOf((score) => score.precision),
        judgedF1: meanOf((score) => score.f1),
      },
    },
    results,
  };
});
