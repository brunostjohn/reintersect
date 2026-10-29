import type { StoryGate } from "@reintersect/effect/schema";
import type { TextStreamPart, ToolSet } from "ai";
import type { StoryCollabClient } from "#stories/collab/client";
import type { StoryModelRoute, StoryTaskRoute } from "#stories/model/routes";
import type { StoryModelCallError } from "#stories/task/errors";
import type { StoryTaskPrompt } from "#stories/task/types";
import type { StoryEvidenceEntry } from "#stories/write/types";
import type { StoryAgentWriteRejectedError } from "./errors.ts";
import { streamText } from "@reintersect/effect/ai";
import { isStepCount } from "ai";
import {
  Array,
  Duration,
  Effect,
  Either,
  Match,
  Option,
  Record,
  Ref,
  Schedule,
  Stream,
  String,
} from "effect";
import { failOnProviderErrorParts } from "#ai/agentStream";
import { makeModelRetrySchedule, withModelRetry } from "#ai/modelResilience";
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
import { writerCallError } from "#stories/write/loopFailure";
import { makeWriterTelemetry } from "#stories/write/writerTelemetry";
import {
  STORY_SEGMENT_MAX_STEPS,
  STORY_SEGMENT_PROMPT_VERSION,
  STORY_SEGMENT_TEXT_FROM_STEP,
} from "./prompt.ts";
import { paceSegment } from "./segmentPace.ts";
import {
  acceptedParagraphs,
  judgeSegment,
  paragraphsText,
  segmentProblems,
} from "./segmentText.ts";
import { parseSegment } from "./sentences.ts";

const STORY_SEGMENT_PROMPT_NAME = "story-segment";

const STORY_SEGMENT_SPAN = "story_segment";

const STEP_SEPARATOR = "\n\n";

export interface SegmentFrame {
  readonly seq: number;
  readonly text: string;
}

type StoryCollabWriteError = Effect.Effect.Error<ReturnType<StoryCollabClient["write"]>>;

export type SegmentFrameWrite = (
  frame: SegmentFrame,
) => Effect.Effect<void, StoryCollabWriteError | StoryAgentWriteRejectedError, StoryCollabClient>;

type SegmentAttemptError =
  | StoryModelCallError
  | StoryCollabWriteError
  | StoryAgentWriteRejectedError;

interface StreamState {
  readonly kept: string;
  readonly step: string;
  readonly stepTools: boolean;
}

const INITIAL_STATE: StreamState = { kept: "", step: "", stepTools: false };

const draftText = ({ kept, step, stepTools }: StreamState) =>
  Array.join(Array.filter([kept, stepTools ? "" : step], String.isNonEmpty), STEP_SEPARATOR);

const advance = (state: StreamState, part: TextStreamPart<ToolSet>) =>
  Match.value(part).pipe(
    Match.discriminators("type")({
      "start-step": (): StreamState => ({ ...state, step: "", stepTools: false }),
      "text-delta": ({ text }): StreamState =>
        state.stepTools ? state : { ...state, step: `${state.step}${text}` },
      "tool-input-start": (): StreamState => ({ ...state, step: "", stepTools: true }),
      "tool-call": (): StreamState => ({ ...state, step: "", stepTools: true }),
      "finish-step": (): StreamState => ({
        ...state,
        kept: state.stepTools ? state.kept : draftText(state),
        step: "",
        stepTools: false,
      }),
    }),
    Match.orElse(() => state),
  );

export interface SegmentScope {
  readonly evidence: Effect.Effect<ReadonlyMap<string, StoryEvidenceEntry>>;
  readonly covered: (gate: StoryGate | null) => boolean;
}

const judgeDraft = (scope: SegmentScope, text: string, final: boolean) =>
  Effect.map(scope.evidence, (evidence) =>
    judgeSegment({ evidence, covered: scope.covered }, parseSegment({ text, final })),
  );

export interface StreamSegmentOptions {
  readonly organizationId: string;
  readonly storyId: string;
  readonly route: StoryTaskRoute;
  readonly prompt: StoryTaskPrompt;
  readonly readTools: ToolSet;
  readonly temperature: Option.Option<number>;
  readonly scope: SegmentScope;
  readonly privacy: boolean;
  readonly privateReads: Ref.Ref<boolean>;
  readonly frame: SegmentFrameWrite;
}

interface AttemptOptions extends StreamSegmentOptions {
  readonly current: StoryModelRoute;
  readonly framed: Ref.Ref<boolean>;
}

const attemptSegment = Effect.fn("stories.interactive.segmentAttempt")(function* (
  options: AttemptOptions,
) {
  const { current, prompt, readTools, scope } = options;
  const settings = yield* storyModelSettings({
    route: current,
    instructions: prompt.instructions,
    toolLoop: true,
  });
  const telemetry = yield* makeWriterTelemetry({
    privateReads: options.privateReads,
    telemetry: {
      modelProvider: storyRouteProvider(current),
      prompt: { name: STORY_SEGMENT_PROMPT_NAME, version: STORY_SEGMENT_PROMPT_VERSION },
      spanName: STORY_SEGMENT_SPAN,
      properties: {
        feature: "stories",
        flow: "segment",
        read_tools: Record.size(readTools) > 0,
      },
      modelParameters: { reasoning_effort: storyRouteReasoning(current) },
    },
  });
  const { fullStream, steps } = yield* streamText({
    ...settings,
    messages: [{ role: "user", content: prompt.user }],
    tools: readTools,
    stopWhen: isStepCount(STORY_SEGMENT_MAX_STEPS),
    prepareStep: ({ stepNumber }) =>
      stepNumber >= STORY_SEGMENT_TEXT_FROM_STEP
        ? { activeTools: [], toolChoice: "none" as const }
        : {},
    temperature: Option.getOrUndefined(options.temperature),
    maxRetries: 0,
    telemetry: {
      isEnabled: true,
      functionId: STORY_SEGMENT_SPAN,
      recordInputs: false,
      recordOutputs: false,
      integrations: [telemetry],
    },
  });

  const paced = yield* paceSegment({
    frame: options.frame,
    framed: options.framed,
    draft: (show) =>
      Stream.runFoldEffect(failOnProviderErrorParts(fullStream), INITIAL_STATE, (state, part) => {
        const next = advance(state, part);

        return judgeDraft(scope, draftText(next), false).pipe(
          Effect.flatMap((judged) => show(paragraphsText(acceptedParagraphs(judged)))),
          Effect.as(next),
        );
      }),
  });
  const done = yield* steps;
  const text = draftText(paced.drafted);

  return {
    text,
    judged: yield* judgeDraft(scope, text, true),
    shown: paced.shown,
    seq: paced.seq,
    firstFrameAt: paced.firstFrameAt,
    steps: done.length,
    toolCalls: Array.reduce(done, 0, (total, { toolCalls }) => total + toolCalls.length),
    costUsd: routeCostUsd(current, done),
    model: storyRouteModel(current),
  };
}, Effect.scoped);

const segmentRetry = (framed: Ref.Ref<boolean>) =>
  withModelRetry(
    makeModelRetrySchedule({
      base: Duration.seconds(1),
      delayCap: Duration.seconds(4),
      totalBudget: Duration.seconds(15),
    }).pipe(Schedule.whileInputEffect(() => Effect.map(Ref.get(framed), (shown) => !shown))),
  );

const callOutcome = (problems: ReadonlyArray<string>) =>
  Array.isNonEmptyReadonlyArray(problems) ? ("problems" as const) : ("accepted" as const);

const failureOutcome = (error: SegmentAttemptError) =>
  error._tag === "StoryModelCallError" ? failedOutcome(error) : ("rejected" as const);

const routeSegment = Effect.fn("stories.interactive.segmentRoute")(function* (
  options: AttemptOptions,
) {
  const model = storyRouteModel(options.current);
  const [elapsed, attempt] = yield* Effect.timed(
    attemptSegment(options).pipe(
      Effect.catchTag("AiGenerationError", (error) => Effect.fail(writerCallError(model, error))),
      segmentRetry(options.framed),
      Effect.either,
    ),
  );

  const problems = Either.match(attempt, {
    onLeft: () => Array.empty<string>(),
    onRight: (streamed) => segmentProblems(streamed.judged),
  });
  const privateRead = yield* Ref.get(options.privateReads);

  yield* recordStoryTaskCall({
    privacy: options.privacy || privateRead,
    row: {
      organizationId: options.organizationId,
      storyId: options.storyId,
      task: "segment",
      model,
      promptVersion: STORY_SEGMENT_PROMPT_VERSION,
      input: Option.some({
        instructions: options.prompt.instructions,
        messages: [{ role: "user", content: options.prompt.user }],
      }),
      output: Either.match(attempt, {
        onLeft: () => Option.none(),
        onRight: ({ text }) => Option.some({ text }),
      }),
      outcome: Either.match(attempt, {
        onLeft: failureOutcome,
        onRight: () => callOutcome(problems),
      }),
      problems,
      costUsd: Either.match(attempt, {
        onLeft: () => null,
        onRight: ({ costUsd }) => Option.getOrNull(costUsd),
      }),
      latencyMs: Duration.toMillis(elapsed),
    },
  });

  return yield* attempt;
});

export const streamSegment = Effect.fn("stories.interactive.streamSegment")(function* (
  options: StreamSegmentOptions,
) {
  const framed = yield* Ref.make(false);

  const primary: AttemptOptions = { ...options, current: options.route.primary, framed };

  return yield* routeSegment(primary).pipe(
    Effect.catchTag("StoryModelCallError", (error) =>
      Effect.flatMap(Ref.get(framed), (shown) =>
        Option.match(
          Option.filter(
            storyFallbackRoute(options.route),
            () => error.failure === "unavailable" && !shown,
          ),
          {
            onNone: () => Effect.fail(error),
            onSome: (current) =>
              Effect.zipRight(
                Effect.logWarning(
                  "The story segment model is unavailable; using the fallback route",
                  {
                    model: storyRouteModel(options.route.primary),
                    fallback: storyRouteModel(current),
                  },
                ),
                routeSegment({ ...primary, current }),
              ),
          },
        ),
      ),
    ),
  );
});

export type StreamedSegment = Effect.Effect.Success<ReturnType<typeof streamSegment>>;
