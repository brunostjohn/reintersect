import type { StepResult, ToolSet } from "ai";
import type { StoryModelRoute, StoryTaskRoute } from "#stories/model/routes";
import type { StoryTaskCallOutcome } from "#stories/task/types";
import type { StoryWriteProblem } from "#stories/write/contract";
import type { StoryWriterLoop } from "#stories/write/loopTypes";
import { streamText } from "@reintersect/effect/ai";
import { isStepCount } from "ai";
import { Array, Duration, Effect, Either, Option, Record, Ref, Stream } from "effect";
import { failOnProviderErrorParts } from "#ai/agentStream";
import { routeCostUsd } from "#stories/model/cost";
import { storyModelSettings } from "#stories/model/language";
import {
  storyFallbackRoute,
  storyRouteModel,
  storyRouteProvider,
  storyRouteReasoning,
} from "#stories/model/routes";
import { failedOutcome } from "#stories/task/judge";
import { recordStoryTaskCall } from "#stories/task/log";
import { STORY_WRITER_MAX_STEPS, STORY_WRITER_TERMINAL_FROM_STEP } from "#stories/write/bounds";
import { isAccountFailure, withWriterRetry, writerCallError } from "#stories/write/loopFailure";
import { StoryWriterOutcome } from "#stories/write/loopTypes";
import { STORY_WRITER_PROMPT_VERSION } from "#stories/write/prompt";
import {
  makeStoryWriterTerminalTools,
  STORY_WRITER_TERMINAL_TOOL_NAMES,
  terminalRecorded,
} from "#stories/write/terminalTools";
import { makeWriterTelemetry } from "#stories/write/writerTelemetry";

const STORY_WRITER_PROMPT_NAME = "story-writer";

const STORY_WRITER_SPAN = "story_writer_pass";

interface RouteOptions {
  readonly route: StoryModelRoute;
  readonly loop: StoryWriterLoop;
}

const attemptRoute = Effect.fn("stories.write.attempt")(function* ({ route, loop }: RouteOptions) {
  const settings = yield* storyModelSettings({
    route,
    instructions: loop.prompt.instructions,
    toolLoop: true,
  });

  const terminal = yield* makeStoryWriterTerminalTools({ ctx: loop.ctx, registry: loop.registry });
  const posthog = yield* makeWriterTelemetry({
    privateReads: loop.privateReads,
    telemetry: {
      modelProvider: storyRouteProvider(route),
      prompt: { name: STORY_WRITER_PROMPT_NAME, version: STORY_WRITER_PROMPT_VERSION },
      spanName: STORY_WRITER_SPAN,
      properties: {
        feature: "stories",
        pass: loop.ctx.pass._tag,
        read_tools: Record.size(loop.readTools) > 0,
        max_steps: STORY_WRITER_MAX_STEPS,
      },
      modelParameters: { reasoning_effort: storyRouteReasoning(route) },
    },
  });

  const { fullStream, steps } = yield* streamText({
    ...settings,
    messages: [{ role: "user", content: loop.prompt.user }],
    tools: { ...loop.readTools, ...terminal.tools },
    toolChoice: "required",
    toolOrder: [],
    maxRetries: 0,
    stopWhen: [isStepCount(STORY_WRITER_MAX_STEPS), terminalRecorded],
    prepareStep: ({ stepNumber }) =>
      stepNumber >= STORY_WRITER_TERMINAL_FROM_STEP
        ? { activeTools: [...STORY_WRITER_TERMINAL_TOOL_NAMES], toolChoice: "required" }
        : {},
    telemetry: {
      isEnabled: true,
      functionId: STORY_WRITER_SPAN,
      recordInputs: false,
      recordOutputs: false,
      integrations: [posthog],
    },
  });

  yield* Stream.runDrain(failOnProviderErrorParts(fullStream));

  return {
    steps: yield* steps,
    outcome: yield* terminal.outcome,
    repaired: yield* terminal.repaired,
  };
}, Effect.scoped);

type WriterAttempt = Effect.Effect.Success<ReturnType<typeof attemptRoute>>;

const stepTrace = (steps: ReadonlyArray<StepResult<ToolSet>>) =>
  Array.map(steps, ({ toolCalls, toolResults }) => ({
    toolCalls: Array.map(toolCalls, ({ toolName, input }) => ({ toolName, input })),
    toolResults: Array.map(toolResults, ({ toolName, output }) => ({ toolName, output })),
  }));

const attemptProblems = ({ outcome }: WriterAttempt) =>
  Option.match(Option.filter(outcome, StoryWriterOutcome.$is("Submitted")), {
    onNone: () => Array.empty<StoryWriteProblem>(),
    onSome: ({ problems }) => problems,
  });

const problemCodes = (problems: ReadonlyArray<StoryWriteProblem>) =>
  Array.map(
    Record.toEntries(Array.groupBy(problems, ({ kind }) => kind)),
    ([kind, same]) => `${kind}: ${same.length}`,
  );

interface LoggedProblemsOptions {
  readonly attempt: WriterAttempt;
  readonly privacy: boolean;
}

const loggedProblems = ({ attempt, privacy }: LoggedProblemsOptions) =>
  privacy
    ? problemCodes(attemptProblems(attempt))
    : Array.map(attemptProblems(attempt), ({ message }) => message);

const attemptOutcome = (attempt: WriterAttempt): StoryTaskCallOutcome =>
  Option.match(attempt.outcome, {
    onNone: () => "malformed",
    onSome: () =>
      Array.isNonEmptyReadonlyArray(attemptProblems(attempt)) ? "problems" : "accepted",
  });

const runRoute = Effect.fn("stories.write.route")(function* ({ route, loop }: RouteOptions) {
  const model = storyRouteModel(route);
  const [elapsed, attempt] = yield* Effect.timed(
    attemptRoute({ route, loop }).pipe(
      Effect.catchTag("AiGenerationError", (error) => Effect.fail(writerCallError(model, error))),
      withWriterRetry,
      Effect.either,
    ),
  );

  const privateRead = yield* Ref.get(loop.privateReads);
  const privacy = loop.privacy || privateRead;

  const taskLogId = yield* recordStoryTaskCall({
    privacy,
    row: {
      organizationId: loop.organizationId,
      storyId: loop.ctx.storyId,
      task: "write",
      model,
      promptVersion: STORY_WRITER_PROMPT_VERSION,
      input: Option.some({
        instructions: loop.prompt.instructions,
        messages: [{ role: "user", content: loop.prompt.user }],
      }),
      output: Either.match(attempt, {
        onLeft: () => Option.none(),
        onRight: ({ steps }) => Option.some({ steps: stepTrace(steps) }),
      }),
      outcome: Either.match(attempt, { onLeft: failedOutcome, onRight: attemptOutcome }),
      problems: Either.match(attempt, {
        onLeft: ({ message }) => [message],
        onRight: (succeeded) => loggedProblems({ attempt: succeeded, privacy }),
      }),
      costUsd: Either.match(attempt, {
        onLeft: () => null,
        onRight: ({ steps }) => Option.getOrNull(routeCostUsd(route, steps)),
      }),
      latencyMs: Duration.toMillis(elapsed),
    },
  });

  return { route, attempt, taskLogId };
});

interface RunRoutesOptions {
  readonly route: StoryTaskRoute;
  readonly loop: StoryWriterLoop;
}

export const runRoutes = Effect.fn("stories.write.routes")(function* ({
  route,
  loop,
}: RunRoutesOptions) {
  const primary = yield* runRoute({ route: route.primary, loop });
  const next = Option.filter(storyFallbackRoute(route), () =>
    Either.match(primary.attempt, {
      onLeft: (error) => failedOutcome(error) === "unavailable" && !isAccountFailure(error),
      onRight: () => false,
    }),
  );
  const fallback = yield* Effect.transposeMapOption(next, (fallbackRoute) =>
    Effect.logWarning("The story writer model is unavailable; using the fallback route", {
      model: storyRouteModel(route.primary),
      fallback: storyRouteModel(fallbackRoute),
    }).pipe(Effect.andThen(runRoute({ route: fallbackRoute, loop }))),
  );

  return { primary, fallback };
});

type RouteRun = Effect.Effect.Success<ReturnType<typeof runRoute>>;

export const runSteps = ({ attempt }: RouteRun) =>
  Either.match(attempt, { onLeft: () => [], onRight: ({ steps }) => steps });

export const runCost = ({ route, attempt }: RouteRun) =>
  Either.match(attempt, {
    onLeft: () => Option.none<number>(),
    onRight: ({ steps }) => routeCostUsd(route, steps),
  });
