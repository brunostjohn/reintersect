import type { StoredMemoryResult } from "#evals/memory/artifacts/storedRun";
import type { MemoryScoredResult } from "#evals/memory/extraction/corpus";
import type { MemoryEvalFixture } from "#evals/memory/extraction/types";
import { EXTRACTION_PROMPT_VERSION } from "@reintersect/agent-memory";
import { Array, Effect, Option } from "effect";
import { readJsonFixture } from "#evals/corpus";
import {
  duplicateFixtureNames,
  findStoredResult,
  firstDefined,
  StoredMemoryRunSchema,
  storedPromptVersions,
  uniqueStrings,
} from "#evals/memory/artifacts/storedRun";
import { producedMemoryViews } from "#evals/memory/extraction/assertionSupport";
import { failedMemoryEvaluation, scoreMemoryExtraction } from "#evals/memory/extraction/assertions";
import { summarizeMemoryExtractionResults } from "#evals/memory/extraction/corpus";
import { readMemoryEvalFixtures } from "#evals/memory/extraction/fixtureBundles";
import { decodeMemoryFixtureWire, describeMemoryIssues } from "#evals/memory/pipeline/evaluate";
import { MEMORY_EVAL_ZERO_USAGE } from "#evals/memory/runs/usage";

export interface ReplayFixtureOptions {
  readonly fixture: MemoryEvalFixture;
  readonly stored: StoredMemoryResult | null;
  readonly duplicated: boolean;
}

const unreplayable = (
  fixture: MemoryEvalFixture,
  stored: StoredMemoryResult | null,
  error: string,
): MemoryScoredResult & { readonly error: string } => ({
  fixture: fixture.name,
  critical: fixture.expectation.critical,
  status: "failed",
  elapsedMs: 0,
  model: stored?.model ?? null,
  reasoningEffort: stored?.reasoningEffort ?? null,
  repairAttempted: stored?.repairAttempted ?? false,
  usage: MEMORY_EVAL_ZERO_USAGE,
  evaluation: failedMemoryEvaluation(fixture),
  error,
});

export const replayStoredFixture = ({ fixture, stored, duplicated }: ReplayFixtureOptions) => {
  if (stored === null) {
    return unreplayable(fixture, stored, "Current fixture has no stored result");
  }
  if (duplicated) {
    return unreplayable(fixture, stored, "Current fixture has multiple stored results");
  }
  if (stored.wire === undefined) {
    return unreplayable(fixture, stored, "Stored result has no replayable wire");
  }

  const decoded = decodeMemoryFixtureWire({ fixture, wire: stored.wire });

  return {
    fixture: fixture.name,
    critical: fixture.expectation.critical,
    status: "completed" as const,
    elapsedMs: 0,
    model: stored.model ?? null,
    reasoningEffort: stored.reasoningEffort ?? null,
    repairAttempted: stored.repairAttempted ?? false,
    usage: MEMORY_EVAL_ZERO_USAGE,
    produced: producedMemoryViews({ source: fixture.source, decoded }),
    dropped: decoded.dropped,
    issues: describeMemoryIssues(decoded.issues),
    evaluation: scoreMemoryExtraction({
      source: fixture.source,
      expectation: fixture.expectation,
      gold: fixture.gold,
      wire: stored.wire,
      decoded,
    }),
  };
};

export interface ReplayMemoryRunOptions {
  readonly runPath: string;
  readonly directory: string;
}

export const replayMemoryExtractionRun = Effect.fn("evals.memory.replay")(function* ({
  runPath,
  directory,
}: ReplayMemoryRunOptions) {
  const fixtures = yield* readMemoryEvalFixtures(directory);
  const run = yield* readJsonFixture(runPath, StoredMemoryRunSchema);
  const duplicates = duplicateFixtureNames(run.results);
  const currentNames = Array.map(fixtures, (fixture) => fixture.name);
  const storedNames = uniqueStrings(Array.map(run.results, (result) => result.fixture));
  const promptVersions = storedPromptVersions(run);
  const results = Array.map(fixtures, (fixture) =>
    replayStoredFixture({
      fixture,
      stored: Option.getOrNull(findStoredResult(run.results, fixture.name)),
      duplicated: Array.contains(duplicates, fixture.name),
    }),
  );

  return {
    mode: "replay" as const,
    sourceArtifactPath: runPath,
    source: {
      extractionPromptVersion: firstDefined([run.summary?.extractionPromptVersion]),
      extractionModel: firstDefined([
        run.summary?.extractionModel,
        ...Array.map(run.results, (result) => result.model),
      ]),
      extractionReasoningEffort: firstDefined([
        run.summary?.extractionReasoningEffort,
        ...Array.map(run.results, (result) => result.reasoningEffort),
      ]),
      fixtureNames: storedNames,
    },
    current: {
      fixtureNames: currentNames,
      extractionPromptVersion: EXTRACTION_PROMPT_VERSION,
    },
    mismatches: {
      fixtures: {
        missingInSource: Array.filter(currentNames, (name) => !Array.contains(storedNames, name)),
        extraInSource: Array.filter(storedNames, (name) => !Array.contains(currentNames, name)),
        duplicateInSource: duplicates,
      },
      versions: {
        sourceExtractionPromptVersions: promptVersions,
        currentExtractionPromptVersion: EXTRACTION_PROMPT_VERSION,
        promptVersionMismatch:
          Array.isEmptyReadonlyArray(promptVersions) ||
          Array.some(promptVersions, (version) => version !== EXTRACTION_PROMPT_VERSION),
      },
    },
    diagnostic: {
      modelCalls: 0 as const,
      validatesCurrentDecoder: true as const,
      validatesDeterministicScorers: true as const,
      validatesModelQuality: false as const,
      validatesSemanticAlignment: false as const,
    },
    summary: summarizeMemoryExtractionResults(results),
    results,
  };
});
