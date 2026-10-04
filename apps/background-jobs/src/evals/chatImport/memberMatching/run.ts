import type { MemberMatchSettings } from "#chatImport/memberSuggestions/types";
import type {
  MatchingCase,
  MatchingIdentity,
  MatchingRunOptions,
  MemberResult,
  RunMetrics,
} from "#evals/chatImport/memberMatching/types";
import { FileSystem, Path } from "@effect/platform";
import { Array, Clock, Console, DateTime, Effect, Option } from "effect";
import {
  CHAT_IMPORT_MATCH_CONFIDENCE_FLOOR,
  CHAT_IMPORT_MATCH_SHORTLIST_FLOOR,
  CHAT_IMPORT_MATCH_SHORTLIST_SIZE,
  chatImportMatchConfig,
} from "#chatImport/memberSuggestions/config";
import { CHAT_IMPORT_MATCH_JEV_QUESTIONS_VERSION } from "#chatImport/memberSuggestions/jevQuestions";
import { CHAT_IMPORT_MATCH_PROMPT_VERSION } from "#chatImport/memberSuggestions/prompt";
import { casesForSplit, versionForSplit } from "#evals/chatImport/memberMatching/corpus/index";
import {
  offlineMemberResults,
  onlineMemberResults,
} from "#evals/chatImport/memberMatching/evaluate";
import {
  checkMatchingGates,
  gateFailures,
  MemberMatchingGateFailedError,
} from "#evals/chatImport/memberMatching/gates";
import { scoreRun } from "#evals/chatImport/memberMatching/score";
import { renderMatchingRun } from "#evals/chatImport/memberMatching/table";
import { makeEvalProgress } from "#evals/progress";

const DEFAULT_ARTIFACT_DIRECTORY = "../../.claude/experiments/chat-import-matching";

const CASE_CONCURRENCY = 4;

const selectedCases = (options: MatchingRunOptions) =>
  Array.filter(
    casesForSplit(options.split),
    (matchingCase) =>
      Array.isEmptyReadonlyArray(options.categories) ||
      Array.some(matchingCase.categories, (category) =>
        Array.contains(options.categories, category),
      ),
  );

const identityOf = (options: MatchingRunOptions, settings: Option.Option<MemberMatchSettings>) =>
  ({
    corpusVersion: versionForSplit(options.split),
    promptVersion: CHAT_IMPORT_MATCH_PROMPT_VERSION,
    jevQuestionsVersion: CHAT_IMPORT_MATCH_JEV_QUESTIONS_VERSION,
    offline: options.offline,
    classifier: Option.getOrElse(
      Option.map(settings, (resolved) => resolved.classifier),
      () => "none" as const,
    ),
    llmModel: Option.getOrNull(Option.map(settings, (resolved) => resolved.llmModel)),
    reasoningEffort: Option.getOrNull(Option.map(settings, (resolved) => resolved.reasoningEffort)),
    jevModel: Option.getOrNull(
      Option.map(
        Option.filter(settings, (resolved) => resolved.classifier === "jev"),
        (resolved) => resolved.jevModel,
      ),
    ),
    floor: CHAT_IMPORT_MATCH_CONFIDENCE_FLOOR,
    runs: options.runs,
    seed: options.seed,
    split: options.split,
    categories: options.categories,
    cases: selectedCases(options).length,
    shortlistSize: CHAT_IMPORT_MATCH_SHORTLIST_SIZE,
    shortlistFloor: CHAT_IMPORT_MATCH_SHORTLIST_FLOOR,
  }) satisfies MatchingIdentity;

const resolveSettings = Effect.fn("evals.chatImport.matching.settings")(function* (
  options: MatchingRunOptions,
) {
  const base = yield* chatImportMatchConfig;

  return {
    classifier: Option.getOrElse(options.classifier, () => base.classifier),
    llmModel: Option.getOrElse(options.model, () => base.llmModel),
    reasoningEffort: Option.getOrElse(options.reasoning, () => base.reasoningEffort),
    jevModel: Option.getOrElse(options.jevModel, () => base.jevModel),
    floor: CHAT_IMPORT_MATCH_CONFIDENCE_FLOOR,
  } satisfies MemberMatchSettings;
});

interface EvaluateRunsOptions<R> {
  readonly options: MatchingRunOptions;
  readonly evaluateCase: (
    matchingCase: MatchingCase,
    run: number,
  ) => Effect.Effect<ReadonlyArray<MemberResult>, never, R>;
}

const evaluateRuns = Effect.fn("evals.chatImport.matching.runs")(function* <R>({
  options,
  evaluateCase,
}: EvaluateRunsOptions<R>) {
  const cases = selectedCases(options);
  const progress = yield* makeEvalProgress("chat-import matching", options.runs * cases.length);

  return yield* Effect.forEach(Array.range(1, options.runs), (run) =>
    Effect.gen(function* () {
      const startedAt = yield* Clock.currentTimeMillis;

      const results = yield* Effect.forEach(
        cases,
        (matchingCase) =>
          evaluateCase(matchingCase, run).pipe(
            Effect.tap(() => progress.step(`run ${run} ${matchingCase.id}`)),
          ),
        { concurrency: CASE_CONCURRENCY },
      );
      const finishedAt = yield* Clock.currentTimeMillis;

      return {
        metrics: scoreRun({
          run,
          online: !options.offline,
          results: Array.flatten(results),
          durationMs: finishedAt - startedAt,
        }),
        results: Array.flatten(results),
      };
    }),
  );
});

interface WriteArtifactOptions {
  readonly options: MatchingRunOptions;
  readonly identity: MatchingIdentity;
  readonly evaluated: ReadonlyArray<{
    readonly metrics: RunMetrics;
    readonly results: ReadonlyArray<MemberResult>;
  }>;
}

const writeArtifact = Effect.fn("evals.chatImport.matching.write")(function* ({
  options,
  identity,
  evaluated,
}: WriteArtifactOptions) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const writtenAtMs = yield* Clock.currentTimeMillis;
  const createdAt = yield* DateTime.now;

  const runs = Array.map(evaluated, (run) => run.metrics);
  const gates = checkMatchingGates(identity, runs);
  const artifact = {
    mode: "chat-import-member-matching-run" as const,
    createdAt: DateTime.formatIso(createdAt),
    identity,
    runs,
    gates,
    members: Array.flatMap(evaluated, (run) => run.results),
  };
  const artifactPath = Option.getOrElse(options.out, () =>
    path.join(
      DEFAULT_ARTIFACT_DIRECTORY,
      `${options.offline ? "offline" : "online"}-${writtenAtMs}.json`,
    ),
  );

  yield* fileSystem.makeDirectory(path.dirname(artifactPath), { recursive: true });
  yield* fileSystem.writeFileString(artifactPath, JSON.stringify(artifact, null, 2));
  yield* Console.log(renderMatchingRun({ artifact, artifactPath }));

  const failures = gateFailures(gates);

  if (Array.isNonEmptyReadonlyArray(failures)) {
    return yield* new MemberMatchingGateFailedError({
      artifactPath,
      failures,
      message: `The member matching run failed ${failures.length} gates:\n${Array.join(failures, "\n")}`,
    });
  }

  return artifactPath;
});

export const runOfflineMatchingEval = Effect.fn("evals.chatImport.matching.offline")(function* (
  options: MatchingRunOptions,
) {
  const evaluated = yield* evaluateRuns({
    options,
    evaluateCase: (matchingCase) => Effect.succeed(offlineMemberResults(matchingCase)),
  });

  return yield* writeArtifact({ options, identity: identityOf(options, Option.none()), evaluated });
});

export const runOnlineMatchingEval = Effect.fn("evals.chatImport.matching.online")(function* (
  options: MatchingRunOptions,
) {
  const settings = yield* resolveSettings(options);

  const evaluated = yield* evaluateRuns({
    options,
    evaluateCase: (matchingCase, run) =>
      onlineMemberResults({ matchingCase, run, seed: options.seed, settings }),
  });

  return yield* writeArtifact({
    options,
    identity: identityOf(options, Option.some(settings)),
    evaluated,
  });
});
