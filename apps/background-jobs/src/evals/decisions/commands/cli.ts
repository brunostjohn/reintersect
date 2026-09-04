import {
  DecisionCompositionContext,
  DecisionCompositionSchema,
  DecisionConversationSchema,
  DecisionExtractionSchema,
  decodeDecisionComposition,
  prepareDecisionComposition,
  prepareDecisionConversation,
} from "@reintersect/decisions";
import { Array, Console, Effect, Option, Schema } from "effect";
import { generateNormalizedPreparedDecision } from "#decisions/extractionGeneration";
import { readJsonFixture } from "#evals/corpus";
import { recordDecisionBaseline } from "#evals/decisions/artifacts/baselineRecord";
import { rejudgeDecisionExtractionRun } from "#evals/decisions/artifacts/rejudge";
import { replayDecisionExtractionRun } from "#evals/decisions/artifacts/replay";
import { rescoreDecisionGraph } from "#evals/decisions/artifacts/rescore";
import { rescoreDecisionComposition } from "#evals/decisions/artifacts/rescoreComposition";
import {
  compositionCorpusSummary,
  extractionCorpusSummary,
} from "#evals/decisions/commands/corpusSummaries";
import {
  evaluateDecisionCompositionCorpus,
  readDecisionCompositionFixtures,
} from "#evals/decisions/composition/corpus";
import { evaluateDecisionStandaloneCorpus } from "#evals/decisions/composition/standaloneCorpus";
import { evaluateDecisionExtractionCorpus } from "#evals/decisions/extraction/corpus";
import {
  decisionEvalCorpusHash,
  readDecisionEvalFixtures,
} from "#evals/decisions/extraction/fixtureBundles";
import { evaluateDecisionExtractionCorpusGraded } from "#evals/decisions/extraction/gradedCorpus";
import {
  evaluateDecisionComposition,
  evaluateDecisionRender,
  runDecisionEvaluation,
} from "#evals/decisions/pipeline/evaluate";
import {
  evaluateDecisionCompositionCorpusRuns,
  evaluateDecisionExtractionCorpusRuns,
  evaluateDecisionExtractionFixtureRuns,
} from "#evals/decisions/runs/multiRun";
import { runDecisionEvalProfile } from "#evals/decisions/runs/profileRun";

export const DECISIONS_EVAL_USAGE =
  "decisions: validate <conversation.json> | validate-corpus <directory> | validate-compose-corpus <directory> | render <conversation.json> <extraction.json> <composition.json> | extract|run <conversation.json> | compose <extraction.json> | extract-corpus|extract-corpus-summary <directory> | compose-corpus|compose-corpus-summary <directory> | extract-corpus-runs|extract-corpus-runs-graded|compose-corpus-runs <directory> <runs> | extract-corpus-graded <directory> | extract-corpus-profile <directory> <profile> | compose-corpus-standalone <directory> | rejudge <run.json> <fixturesDirectory> | replay <saved-run> <directory> | rescore-graph <saved-run> <saved-rejudge> <directory> | rescore-compose <saved-run> <fixturesDirectory> | record-baseline <saved-run> <fixturesDirectory> <codeRevision>";

class DecisionsEvalCliError extends Schema.TaggedError<DecisionsEvalCliError>()(
  "DecisionsEvalCliError",
  { message: Schema.String },
) {}

const printJson = (value: unknown) => Console.log(JSON.stringify(value, null, 2));
const printUsage = (value: unknown) => Console.error(JSON.stringify({ usage: value }, null, 2));

interface RescoreCommandOptions {
  readonly command: string;
  readonly first: string | undefined;
  readonly second: string | undefined;
  readonly third: string | undefined;
}

const rescoreCommand = ({ command, first, second, third }: RescoreCommandOptions) => {
  if (
    command === "rescore-graph" &&
    first !== undefined &&
    second !== undefined &&
    third !== undefined
  ) {
    return Option.some(
      rescoreDecisionGraph({ runPath: first, rejudgePath: second, directory: third }).pipe(
        Effect.flatMap(printJson),
      ),
    );
  }
  if (command === "rescore-compose" && first !== undefined && second !== undefined) {
    return Option.some(
      rescoreDecisionComposition({ runPath: first, directory: second }).pipe(
        Effect.flatMap(printJson),
      ),
    );
  }

  return Option.none();
};

export const decisionsCommandWithoutModel = (command: string, paths: readonly string[]) => {
  const [first, second, third] = paths;

  if (command === "validate" && first !== undefined) {
    return Option.some(
      readJsonFixture(first, DecisionConversationSchema).pipe(
        Effect.flatMap(prepareDecisionConversation),
        Effect.map((prepared) => prepared.conversation),
        Effect.flatMap(printJson),
      ),
    );
  }
  if (command === "validate-corpus" && first !== undefined) {
    return Option.some(
      readDecisionEvalFixtures(first).pipe(
        Effect.map(Array.map(({ name }) => name)),
        Effect.flatMap(printJson),
      ),
    );
  }
  if (command === "validate-compose-corpus" && first !== undefined) {
    return Option.some(
      readDecisionCompositionFixtures(first).pipe(
        Effect.map(Array.map(({ name }) => name)),
        Effect.flatMap(printJson),
      ),
    );
  }
  if (command === "render" && first !== undefined && second !== undefined && third !== undefined) {
    return Option.some(
      Effect.gen(function* () {
        const conversation = yield* readJsonFixture(first, DecisionConversationSchema);
        const extraction = yield* readJsonFixture(second, DecisionExtractionSchema);
        const composition = yield* readJsonFixture(third, DecisionCompositionSchema);
        if (extraction.outcome === "insufficient") {
          return yield* new DecisionsEvalCliError({ message: extraction.reason });
        }

        const preparedConversation = yield* prepareDecisionConversation(conversation);
        const preparedComposition = prepareDecisionComposition(extraction, preparedConversation);
        const validated = yield* decodeDecisionComposition({
          title: composition.title,
          summary: composition.summary,
          context: composition.context,
        }).pipe(Effect.provideService(DecisionCompositionContext, preparedComposition));

        return yield* evaluateDecisionRender({
          composition: validated,
          preparedComposition,
          preparedConversation,
        }).pipe(Effect.flatMap(printJson));
      }),
    );
  }
  if (command === "replay" && first !== undefined && second !== undefined) {
    return Option.some(
      replayDecisionExtractionRun({ runPath: first, directory: second }).pipe(
        Effect.flatMap(printJson),
      ),
    );
  }
  const rescore = rescoreCommand({ command, first, second, third });
  if (Option.isSome(rescore)) {
    return rescore;
  }
  if (
    command === "record-baseline" &&
    first !== undefined &&
    second !== undefined &&
    third !== undefined
  ) {
    return Option.some(
      Effect.gen(function* () {
        const fixtures = yield* readDecisionEvalFixtures(second);

        return yield* recordDecisionBaseline({
          artifactPath: first,
          codeRevision: third,
          currentCorpus: {
            hash: decisionEvalCorpusHash(fixtures),
            fixtureNames: Array.map(fixtures, (fixture) => fixture.name),
          },
        });
      }).pipe(Effect.flatMap(printJson)),
    );
  }

  return Option.none();
};

const parseRunCount = Schema.decodeUnknownOption(
  Schema.NumberFromString.pipe(Schema.int(), Schema.between(1, 20)),
);

const extractDecisionCorpusProfile = (
  directory: string,
  profileName: string,
  onlyFlagPresent: boolean,
) =>
  runDecisionEvalProfile({
    directory,
    profile: profileName,
    onlyFlagPresent,
    execute: ({ fixtures, profile }) =>
      evaluateDecisionExtractionFixtureRuns({
        fixtures,
        runs: profile.runs,
        graded: profile.graded,
      }),
  }).pipe(Effect.flatMap(printJson));

export interface DecisionsCommandOptions {
  readonly onlyFlagPresent?: boolean;
}

export const decisionsCommandWithModel = (
  command: string,
  paths: readonly string[],
  options: DecisionsCommandOptions = {},
) => {
  const [first, second] = paths;

  if (first === undefined) {
    return Option.none();
  }
  switch (command) {
    case "rejudge":
      return second === undefined
        ? Option.none()
        : Option.some(
            rejudgeDecisionExtractionRun({ runPath: first, directory: second }).pipe(
              Effect.flatMap(printJson),
            ),
          );
    case "extract-corpus-profile":
      return second === undefined
        ? Option.none()
        : Option.some(
            extractDecisionCorpusProfile(first, second, options.onlyFlagPresent ?? false),
          );
    case "compose-corpus-standalone":
      return Option.some(evaluateDecisionStandaloneCorpus(first).pipe(Effect.flatMap(printJson)));
    case "extract-corpus-graded":
      return Option.some(
        evaluateDecisionExtractionCorpusGraded(first).pipe(Effect.flatMap(printJson)),
      );
    case "extract-corpus-runs":
    case "extract-corpus-runs-graded":
      return Option.map(parseRunCount(second), (runs) =>
        evaluateDecisionExtractionCorpusRuns({
          directory: first,
          runs,
          graded: command === "extract-corpus-runs-graded",
        }).pipe(Effect.flatMap(printJson)),
      );
    case "compose-corpus-runs":
      return Option.map(parseRunCount(second), (runs) =>
        evaluateDecisionCompositionCorpusRuns({ directory: first, runs }).pipe(
          Effect.flatMap(printJson),
        ),
      );
    case "extract":
      return Option.some(
        Effect.gen(function* () {
          const conversation = yield* readJsonFixture(first, DecisionConversationSchema);
          const prepared = yield* prepareDecisionConversation(conversation);
          const result = yield* generateNormalizedPreparedDecision(prepared);

          yield* printUsage(result.usage);
          return yield* printJson(result.extraction);
        }),
      );
    case "compose":
      return Option.some(
        readJsonFixture(first, DecisionExtractionSchema).pipe(
          Effect.flatMap(evaluateDecisionComposition),
          Effect.flatMap(printJson),
        ),
      );
    case "run":
      return Option.some(
        readJsonFixture(first, DecisionConversationSchema).pipe(
          Effect.flatMap(runDecisionEvaluation),
          Effect.flatMap(printJson),
        ),
      );
    case "extract-corpus":
      return Option.some(evaluateDecisionExtractionCorpus(first).pipe(Effect.flatMap(printJson)));
    case "extract-corpus-summary":
      return Option.some(extractionCorpusSummary(first));
    case "compose-corpus":
      return Option.some(evaluateDecisionCompositionCorpus(first).pipe(Effect.flatMap(printJson)));
    case "compose-corpus-summary":
      return Option.some(compositionCorpusSummary(first));
    default:
      return Option.none();
  }
};
