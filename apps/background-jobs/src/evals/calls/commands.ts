import { prepareCallSummaryInput } from "@reintersect/calls";
import { Array, Console, Effect, Option } from "effect";
import { buildCallSummaryInput } from "#calls/summaryInput";
import { callSummaryModel, openRouterCallSummaryGenerate } from "#calls/summaryModel";
import { summarizePreparedCall } from "#calls/summaryPipeline";
import { evalCorpusConcurrency, readJsonFixture, readNumberedFixtures } from "#evals/corpus";
import {
  type CallSummaryEvalFixture,
  CallSummaryEvalFixtureSchema,
  fixtureSummarySource,
} from "./fixture";
import { aggregateCallSummaryScores, scoreCallSummary } from "./score";

export const CALLS_EVAL_USAGE = "calls: validate <directory> | summarize <directory>";

const printJson = (value: unknown) => Console.log(JSON.stringify(value, null, 2));

const readCallSummaryFixtures = (directory: string) =>
  readNumberedFixtures(directory, (path) => readJsonFixture(path, CallSummaryEvalFixtureSchema));

const prepareFixture = (fixture: CallSummaryEvalFixture) => {
  const input = buildCallSummaryInput(fixtureSummarySource(fixture));

  return { input, prepared: prepareCallSummaryInput(input) };
};

const validateFixture = (name: string, fixture: CallSummaryEvalFixture) => {
  const { prepared } = prepareFixture(fixture);
  const prompt = [prepared.prompt, ...prepared.chunks].join("\n").toLowerCase();
  const outsideRoom = fixture.outsideRoom.join("\n").toLowerCase();
  const expectedOwners = Array.filterMap(fixture.expected.nextSteps, (step) =>
    Option.fromNullable(step.ownerHandle),
  );

  return {
    fixture: name,
    handles: prepared.handles,
    segments: prepared.segmentSeqs.length,
    tokenEstimate: prepared.tokenEstimate,
    chunks: prepared.chunks.length,
    unknownExpectedOwners: Array.filter(
      expectedOwners,
      (handle) => !prepared.handles.includes(handle),
    ),
    unknownForbiddenOwners: Array.filter(
      fixture.expected.forbiddenOwners,
      (handle) => !prepared.handles.includes(handle),
    ),
    leakedStringsInPrompt: Array.filter(fixture.expected.leakedStrings, (leaked) =>
      prompt.includes(leaked.toLowerCase()),
    ),
    leakedStringsMissingOutsideRoom: Array.filter(
      fixture.expected.leakedStrings,
      (leaked) => !outsideRoom.includes(leaked.toLowerCase()),
    ),
  };
};

const validateCorpus = (directory: string) =>
  Effect.map(readCallSummaryFixtures(directory), (fixtures) => ({
    mode: "validate" as const,
    directory,
    diagnostic: { modelCalls: 0 as const },
    fixtures: Array.map(fixtures, ({ name, value }) => validateFixture(name, value)),
  }));

const summarizeCorpus = (directory: string) =>
  Effect.gen(function* () {
    const fixtures = yield* readCallSummaryFixtures(directory);
    const concurrency = yield* evalCorpusConcurrency;
    const model = yield* callSummaryModel;

    const results = yield* Effect.forEach(
      fixtures,
      ({ name, value }) => {
        const { input, prepared } = prepareFixture(value);

        return summarizePreparedCall({
          input,
          prepared,
          generate: openRouterCallSummaryGenerate(model),
        }).pipe(
          Effect.map((outcome) => ({
            name,
            score: Option.some(scoreCallSummary({ fixture: value, input, outcome })),
            output: Option.some(outcome.wire),
            error: null,
          })),
          Effect.catchAll((error) =>
            Effect.succeed({
              name,
              score: Option.none(),
              output: Option.none(),
              error: String(error),
            }),
          ),
        );
      },
      { concurrency },
    );
    const scores = Array.filterMap(results, (result) => result.score);

    return {
      mode: "summarize" as const,
      directory,
      model,
      integrity: {
        fixtures: fixtures.length,
        scored: scores.length,
        generationFailures: Array.filter(results, (result) => result.error !== null).length,
      },
      summary: aggregateCallSummaryScores(scores),
      fixtures: Array.map(results, ({ name, score, output, error }) => ({
        name,
        score: Option.getOrNull(score),
        output: Option.getOrNull(output),
        error,
      })),
    };
  });

export const callsCommandWithoutModel = (command: string, paths: readonly string[]) => {
  const [directory] = paths;

  if (command === "validate" && directory !== undefined) {
    return Option.some(validateCorpus(directory).pipe(Effect.flatMap(printJson)));
  }

  return Option.none();
};

export const callsCommandWithModel = (command: string, paths: readonly string[]) => {
  const [directory] = paths;

  if (command === "summarize" && directory !== undefined) {
    return Option.some(summarizeCorpus(directory).pipe(Effect.flatMap(printJson)));
  }

  return Option.none();
};
