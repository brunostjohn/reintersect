import { CALL_SUMMARY_REINTERSECT_OWNER, prepareCallSummaryInput } from "@reintersect/calls";
import { Array, Console, Effect, Option, pipe, Schema } from "effect";
import { buildCallSummaryInput } from "#calls/summaryInput";
import { callSummaryModel, openRouterCallSummaryGenerate } from "#calls/summaryModel";
import { summarizePreparedCall } from "#calls/summaryPipeline";
import { evalCorpusConcurrency, readJsonFixture, readNumberedFixtures } from "#evals/corpus";
import { parseEvalFlags } from "#evals/flags";
import { EchoReplayLive, runEchoReplay } from "./echoReplay";
import {
  type CallSummaryEvalFixture,
  CallSummaryEvalFixtureSchema,
  fixtureSummarySource,
} from "./fixture";
import { CALL_LIVE_EVAL_DEFAULT_MODEL, runCallLiveEval } from "./liveRun";
import { validateCallLiveCorpus } from "./liveValidate";
import { aggregateCallSummaryScores, scoreCallSummary } from "./score";

export const CALLS_EVAL_USAGE =
  "calls: validate <directory> | summarize <directory> | live-validate <directory> | live <directory> [--runs=<1..10>] [--model=<id>] [--out=<report.json>] | echo-replay <callId> [--topics=<a|b>] [--out=<report.json>]";

const DEFAULT_LIVE_RUNS = "3";

const TOPIC_SEPARATOR = "|";

const parseLiveRuns = Schema.decodeUnknownOption(
  Schema.NumberFromString.pipe(Schema.int(), Schema.between(1, 10)),
);

const parseLiveModel = Schema.decodeUnknownOption(
  Schema.String.pipe(Schema.pattern(/^[\w.-]+\/[\w.:-]+$/)),
);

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
      (handle) => handle !== CALL_SUMMARY_REINTERSECT_OWNER && !prepared.handles.includes(handle),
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
  const { positionals, flags } = parseEvalFlags(paths);
  const [target] = positionals;

  if (command === "validate" && target !== undefined) {
    return Option.some(validateCorpus(target).pipe(Effect.flatMap(printJson)));
  }
  if (command === "live-validate" && target !== undefined) {
    return Option.some(validateCallLiveCorpus(target).pipe(Effect.flatMap(printJson)));
  }
  if (command === "echo-replay" && target !== undefined) {
    return Option.some(
      runEchoReplay({
        callId: target,
        topics: pipe(
          (flags.get("topics") ?? "").split(TOPIC_SEPARATOR),
          Array.map((topic) => topic.trim()),
          Array.filter((topic) => topic.length > 0),
        ),
        out: Option.fromNullable(flags.get("out")),
      }).pipe(Effect.provide(EchoReplayLive)),
    );
  }

  return Option.none();
};

export const callsCommandWithModel = (command: string, paths: readonly string[]) => {
  const { positionals, flags } = parseEvalFlags(paths);
  const [directory] = positionals;

  if (command === "summarize" && directory !== undefined) {
    return Option.some(summarizeCorpus(directory).pipe(Effect.flatMap(printJson)));
  }
  if (command !== "live" || directory === undefined) return Option.none();

  return Option.map(
    Option.all({
      runs: parseLiveRuns(flags.get("runs") ?? DEFAULT_LIVE_RUNS),
      model: parseLiveModel(flags.get("model") ?? CALL_LIVE_EVAL_DEFAULT_MODEL),
    }),
    ({ runs, model }) =>
      runCallLiveEval({ directory, runs, model, out: Option.fromNullable(flags.get("out")) }),
  );
};
