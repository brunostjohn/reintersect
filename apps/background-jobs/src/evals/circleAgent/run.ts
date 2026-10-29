import type { ModelProvider } from "@reintersect/database";
import type { CircleAgentModelRoute } from "#circleAgent/loopTypes";
import type { ObservedOutcome } from "#evals/circleAgent/observationTypes";
import type { CircleAgentFixtureScore } from "#evals/circleAgent/scorers";
import type { CircleAgentEvalFixture } from "#evals/circleAgent/types";
import type { EvalProgress } from "#evals/progress";
import { createHash } from "node:crypto";
import { FileSystem, Path } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import { AiObservability } from "@reintersect/effect/services";
import { Array, Clock, Config, Effect, Either, Layer, Option, Schema } from "effect";
import { CIRCLE_AGENT_ANSWER_FROM_STEP, CIRCLE_AGENT_MAX_STEPS } from "#circleAgent/bounds";
import { MAX_CONNECTION_WRITES, MAX_MEMORY_WRITES } from "#circleAgent/ledgerTools";
import { runCircleAgentOutcomeLoop } from "#circleAgent/loop";
import { OVERLAP_MENTION_CAP, UNPROMPTED_MENTION_CAP } from "#circleAgent/modes";
import { CircleAgentChoice } from "#circleAgent/outcomeTools";
import { CIRCLE_AGENT_PROMPT_VERSION } from "#circleAgent/prompt";
import { MAX_REPLY_MENTIONS } from "#circleAgent/replyMentions";
import { MAX_REPLY_BLOCKS, MAX_REPLY_CARDS } from "#circleAgent/visualReply/tags";
import { MAX_CIRCLE_WRITES } from "#circleAgent/writeLedger";
import { CONNECTION_SIMULATOR_VERSION } from "#evals/circleAgent/connectionSimulator";
import { circleAgentCorpusHash, readCircleAgentFixtures } from "#evals/circleAgent/fixtures";
import { circleAgentEvalPrompt } from "#evals/circleAgent/prompt";
import { makeGenerationRecorder, sumUsage } from "#evals/circleAgent/recorder";
import { circleAgentEvalRoute } from "#evals/circleAgent/route";
import { runAggregate } from "#evals/circleAgent/runAggregate";
import { CIRCLE_AGENT_METRIC_VERSION, scoreCircleAgentFixture } from "#evals/circleAgent/scorers";
import { makeSimulatedTools } from "#evals/circleAgent/simulators";
import { renderedStoryLeaks } from "#evals/circleAgent/storyChecks";
import { summarizeCircleAgentRun } from "#evals/circleAgent/summary";
import { CircleAgentEvalError } from "#evals/circleAgent/types";
import { circleAgentFixtureProblems } from "#evals/circleAgent/validate";
import { makeEvalProgress } from "#evals/progress";

export const CIRCLE_AGENT_EVAL_MAX_RUNS = 5;

export const circleAgentEvalConcurrency = Config.integer("CIRCLE_AGENT_EVAL_CONCURRENCY").pipe(
  Config.withDefault(2),
  Config.map((value) => Math.min(Math.max(value, 1), 4)),
);

const EvalSignInStateLive = Layer.succeed(PrismaService, {
  thirdPartyModelAuth: { findMany: () => Effect.succeed([]) },
} as never);

const ErrorTag = Schema.Struct({ _tag: Schema.String });

const failureTag = (error: unknown) =>
  Option.match(Schema.decodeUnknownOption(ErrorTag)(error), {
    onNone: () => "UnknownFailure",
    onSome: ({ _tag }) => _tag,
  });

const observedOutcome = CircleAgentChoice.$match({
  Reply: ({ message }): ObservedOutcome => ({ tool: "Reply", text: message, emoji: null }),
  React: ({ key }): ObservedOutcome => ({ tool: "React", text: null, emoji: key }),
  StartChat: ({ message }): ObservedOutcome => ({ tool: "StartChat", text: message, emoji: null }),
  ScheduleCall: ({ message }): ObservedOutcome => ({ tool: "Reply", text: message, emoji: null }),
  StartRun: ({ acknowledgement, brief }): ObservedOutcome => ({
    tool: "StartRun",
    text: `${acknowledgement}\n\n${brief}`,
    emoji: null,
  }),
  StartDecision: (): ObservedOutcome => ({ tool: "StartDecision", text: null, emoji: null }),
  OpenSharedConversation: ({ opener }): ObservedOutcome => ({
    tool: "OpenSharedConversation",
    text: opener,
    emoji: null,
  }),
  StayQuiet: (): ObservedOutcome => ({ tool: "StayQuiet", text: null, emoji: null }),
});

interface RunFixtureOptions {
  readonly fixture: CircleAgentEvalFixture;
  readonly route: CircleAgentModelRoute;
  readonly progress: EvalProgress;
}

const runFixture = Effect.fn("evals.circleAgent.fixture")(function* ({
  fixture,
  route,
  progress,
}: RunFixtureOptions) {
  const recorder = yield* makeGenerationRecorder;
  const simulated = yield* makeSimulatedTools(fixture.input);
  const prompt = yield* circleAgentEvalPrompt(fixture);

  const startedAt = yield* Clock.currentTimeMillis;
  const loop = yield* runCircleAgentOutcomeLoop({
    route,
    instructions: prompt.instructions,
    message: prompt.message,
    images: prompt.context.requestImages,
    tools: simulated.tools,
    stopToolNames: simulated.stopToolNames,
    choice: simulated.choice,
  }).pipe(
    Effect.provideService(AiObservability, recorder.observability),
    Effect.provide(EvalSignInStateLive),
    Effect.mapError(failureTag),
    Effect.either,
    Effect.catchAllDefect(() => Effect.succeed(Either.left("Defect"))),
  );
  const finishedAt = yield* Clock.currentTimeMillis;

  const choice = yield* simulated.choice;
  const calls = yield* simulated.calls;
  const generations = yield* recorder.generations;
  const result = Option.map(Either.getRight(loop), ({ loop: finished }) => finished);
  const score = scoreCircleAgentFixture({
    fixture,
    instructions: prompt.instructions,
    observation: {
      outcome: Option.getOrNull(Option.map(choice, observedOutcome)),
      calls,
      emittedToolNames: Array.flatMap(generations, ({ toolNames }) => toolNames),
      steps: Option.match(result, { onNone: () => 0, onSome: ({ steps }) => steps }),
      loopToolCalls: Option.match(result, {
        onNone: () => 0,
        onSome: ({ toolCalls }) => toolCalls,
      }),
      modelCalls: generations.length,
      zeroUsageModelCalls: Array.filter(
        generations,
        ({ failed, usage }) => !failed && usage.inputTokens + usage.outputTokens === 0,
      ).length,
      usage: sumUsage(Array.map(generations, ({ usage }) => usage)),
      exhausted: Option.exists(result, ({ exhausted }) => exhausted),
      latencyMs: finishedAt - startedAt,
      error: Option.getOrNull(Either.getLeft(loop)),
    },
  });

  yield* progress.step(`${fixture.name} ${score.actual}${score.correct ? "" : " (miss)"}`);

  return score;
});

interface ExecuteRunOptions {
  readonly fixtures: ReadonlyArray<CircleAgentEvalFixture>;
  readonly route: CircleAgentModelRoute;
  readonly concurrency: number;
  readonly run: number;
}

const executeRun = Effect.fn("evals.circleAgent.executeRun")(function* ({
  fixtures,
  route,
  concurrency,
  run,
}: ExecuteRunOptions) {
  const progress = yield* makeEvalProgress(`circle-agent run ${run}`, fixtures.length);

  const scores: ReadonlyArray<CircleAgentFixtureScore> = yield* Effect.forEach(
    fixtures,
    (fixture) => runFixture({ fixture, route, progress }),
    { concurrency },
  );

  return { run, summary: summarizeCircleAgentRun({ fixtures, scores }), fixtures: scores };
});

interface RenderedPrompt {
  readonly instructions: string;
  readonly message: string;
  readonly images: ReadonlyArray<string>;
}

const renderedPromptHash = (prompts: ReadonlyArray<RenderedPrompt>) =>
  createHash("sha256").update(JSON.stringify(prompts)).digest("hex");

export interface RunCircleAgentEvalOptions {
  readonly directory: string;
  readonly out: string;
  readonly runs: number;
  readonly provider: Option.Option<ModelProvider>;
  readonly codeRevision: string | null;
}

export const runCircleAgentEval = Effect.fn("evals.circleAgent.run")(function* ({
  directory,
  out,
  runs,
  provider,
  codeRevision,
}: RunCircleAgentEvalOptions) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const fixtures = yield* readCircleAgentFixtures(directory);
  const leaks = yield* Effect.forEach(fixtures, renderedStoryLeaks);
  const problems = [
    ...Array.flatMap(fixtures, circleAgentFixtureProblems),
    ...Array.flatten(leaks),
  ];

  if (Array.isNonEmptyReadonlyArray(problems)) {
    return yield* new CircleAgentEvalError({
      message: `fixtures fail validation, so nothing ran: ${problems.join("; ")}`,
    });
  }

  const concurrency = yield* circleAgentEvalConcurrency;
  const route = yield* circleAgentEvalRoute(provider);
  const prompts = yield* Effect.forEach(fixtures, (fixture) =>
    Effect.map(circleAgentEvalPrompt(fixture), ({ instructions, message }) => ({
      instructions,
      message,
      images: Array.map(fixture.imageFiles, ({ sha256 }) => sha256),
    })),
  );
  const startedAt = yield* Clock.currentTimeMillis;

  const identity = {
    promptVersion: CIRCLE_AGENT_PROMPT_VERSION,
    renderedPromptHash: renderedPromptHash(prompts),
    modelProvider: route.modelProvider,
    model: route.model.id,
    reasoningEffort: route.reasoningEffort ?? null,
    routeSelection: Option.match(provider, {
      onNone: () => "production default",
      onSome: (pinned) => `pinned to ${pinned}`,
    }),
    corpusHash: circleAgentCorpusHash(fixtures),
    selectedFixtures: Array.map(fixtures, ({ name }) => name),
    metricVersion: CIRCLE_AGENT_METRIC_VERSION,
    connectionSimulatorVersion: CONNECTION_SIMULATOR_VERSION,
    bounds: {
      maxSteps: CIRCLE_AGENT_MAX_STEPS,
      answerFromStep: CIRCLE_AGENT_ANSWER_FROM_STEP,
      maxConnectionWrites: MAX_CONNECTION_WRITES,
      maxMemoryWrites: MAX_MEMORY_WRITES,
      maxCircleWrites: MAX_CIRCLE_WRITES,
      mentionCaps: {
        reply: MAX_REPLY_MENTIONS,
        unprompted: UNPROMPTED_MENTION_CAP,
        overlap: OVERLAP_MENTION_CAP,
      },
      visualCaps: { blocks: MAX_REPLY_BLOCKS, cards: MAX_REPLY_CARDS },
    },
    judge: null,
    codeRevision,
    runCount: runs,
    concurrency,
    startedAt: new Date(startedAt).toISOString(),
  };

  const results = yield* Effect.forEach(Array.range(1, runs), (run) =>
    executeRun({ fixtures, route, concurrency, run }),
  );
  const artifact = {
    mode: "run" as const,
    identity,
    integrity: Array.map(results, ({ run, summary }) => ({ run, ...summary.integrity })),
    aggregate: runAggregate(Array.map(results, ({ summary }) => summary)),
    runs: results,
  };

  yield* fileSystem.makeDirectory(path.dirname(out), { recursive: true });
  yield* fileSystem.writeFileString(out, `${JSON.stringify(artifact, null, 2)}\n`);

  return artifact;
});
