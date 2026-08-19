import type {
  StoredExtractionResult,
  StoredExtractionRun,
} from "#evals/decisions/artifacts/replayArtifact";
import type { DecisionEvalFixture } from "#evals/decisions/extraction/types";
import { Array, Option, Order, pipe } from "effect";

export interface ReplaySourceMetadata {
  readonly profile: string | null;
  readonly selectedFixtureNames: readonly string[] | null;
  readonly extractionPromptVersion: string | null;
  readonly extractionModel: string | null;
  readonly extractionReasoningEffort: string | null;
  readonly models: readonly string[];
}

export interface ReplayFixtureSelection {
  readonly fixtures: readonly DecisionEvalFixture[];
  readonly currentNames: readonly string[];
  readonly missingInSource: readonly string[];
  readonly missingInCurrent: readonly string[];
  readonly extraInSource: readonly string[];
  readonly duplicateInSource: readonly string[];
}

export const uniqueStrings = (values: readonly string[]) =>
  pipe(values, Array.sort(Order.string), Array.dedupe);

export const namesWithMultipleResults = (results: readonly StoredExtractionResult[]) => {
  const names = Array.map(results, (result) => result.fixture);

  return uniqueStrings(
    Array.filter(
      uniqueStrings(names),
      (name) => Array.filter(names, (value) => value === name).length > 1,
    ),
  );
};

const firstDefined = (values: readonly (string | null | undefined)[]) =>
  Option.getOrNull(
    Array.findFirst(values, (value): value is string => value !== null && value !== undefined),
  );

const selectedFixtureNames = (run: StoredExtractionRun) => run.selectedFixtureNames ?? null;

export const sourcePromptVersions = (run: StoredExtractionRun) =>
  uniqueStrings(
    Array.filterMap(
      [
        run.extractionPromptVersion,
        run.summary?.extractionPromptVersion,
        ...Array.map(run.results, (result) => result.promptVersion),
      ],
      Option.fromNullable,
    ),
  );

export const sourceMetadata = (run: StoredExtractionRun): ReplaySourceMetadata => ({
  profile: run.profile ?? null,
  selectedFixtureNames: selectedFixtureNames(run),
  extractionPromptVersion: firstDefined([
    run.extractionPromptVersion,
    run.summary?.extractionPromptVersion,
    ...Array.map(run.results, (result) => result.promptVersion),
  ]),
  extractionModel: firstDefined([
    run.extractionModel,
    run.summary?.extractionModel,
    ...Array.map(run.results, (result) => result.model),
  ]),
  extractionReasoningEffort: firstDefined([
    run.extractionReasoningEffort,
    run.summary?.extractionReasoningEffort,
    ...Array.map(run.results, (result) => result.reasoningEffort),
  ]),
  models: uniqueStrings(
    Array.filterMap(
      Array.map(run.results, (result) => result.model),
      Option.fromNullable,
    ),
  ),
});

const profileUsesCurrentCorpus = (profile: string | undefined) =>
  profile === "candidate" || profile === "baseline";

export const selectReplayFixtures = ({
  fixtures,
  run,
}: {
  readonly fixtures: readonly DecisionEvalFixture[];
  readonly run: StoredExtractionRun;
}): ReplayFixtureSelection => {
  const allCurrentNames = Array.map(fixtures, (fixture) => fixture.name);
  const selectedNames = selectedFixtureNames(run);
  const useCurrentCorpus = selectedNames === null || profileUsesCurrentCorpus(run.profile);
  const intendedNames = useCurrentCorpus ? allCurrentNames : (selectedNames ?? []);
  const intendedNameSet = new Set(intendedNames);
  const sourceNames = Array.map(run.results, (result) => result.fixture);
  const sourceNameSet = new Set(sourceNames);

  return {
    fixtures: useCurrentCorpus
      ? fixtures
      : Array.filter(fixtures, (fixture) => intendedNameSet.has(fixture.name)),
    currentNames: Array.filter(allCurrentNames, (name) => intendedNameSet.has(name)),
    missingInSource: Array.filter(intendedNames, (name) => !sourceNameSet.has(name)),
    missingInCurrent: Array.filter(intendedNames, (name) => !Array.contains(allCurrentNames, name)),
    extraInSource: uniqueStrings(Array.filter(sourceNames, (name) => !intendedNameSet.has(name))),
    duplicateInSource: namesWithMultipleResults(run.results),
  };
};
