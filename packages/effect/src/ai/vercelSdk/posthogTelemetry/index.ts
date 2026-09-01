import type { GenerateTextStepStartEvent, InferTelemetryEvent, Telemetry } from "ai";
import type { PostHogTelemetryOptions } from "./types";
import { isAbortError } from "@ai-sdk/provider-utils";
import { createId } from "@paralleldrive/cuid2";
import { Clock, Effect, Option, Ref, Runtime } from "effect";
import {
  AiObservability,
  currentAiTrace,
  modelMessagesToPostHog,
  toolsFromAiSdkPreparedTools,
} from "#services/aiObservability/index";
import {
  CANCELLED_OUTCOME,
  type CallEndEvent,
  type CallStartEvent,
  type ClosedOutcome,
  captureErrorFromStream,
  errorOfEvent,
  generationFromCallEnd,
  generationFromOutcome,
  modelParametersFromCallStart,
  outcomeFromScopeExit,
  spanFromStreamError,
  spanFromToolEnd,
  type ToolEndEvent,
  toolCallIds,
} from "./events";
import {
  closeModelCall,
  finishModelCall,
  initialTelemetryState,
  openModelCall,
  startStep,
  takeToolParent,
} from "./state";

export type { PostHogTelemetryOptions } from "./types";

type StepStartEvent = InferTelemetryEvent<GenerateTextStepStartEvent>;

export const makePostHogTelemetry = Effect.fn("ai.posthogTelemetry.make")(function* (
  options: PostHogTelemetryOptions,
) {
  const observability = yield* AiObservability;
  const ambientTrace = yield* currentAiTrace;
  const runtime = yield* Effect.runtime<never>();
  const state = yield* Ref.make(initialTelemetryState);

  const trace = Option.getOrUndefined(ambientTrace);

  const closeOpenCall = ({ outcome, properties }: ClosedOutcome) =>
    Effect.gen(function* () {
      const open = yield* Ref.modify(state, closeModelCall);
      if (Option.isNone(open)) return;

      const endedAt = yield* Clock.currentTimeMillis;

      yield* observability.captureGeneration(
        generationFromOutcome({ options, trace, open: open.value, endedAt, outcome, properties }),
      );
    });

  yield* Effect.addFinalizer((exit) => closeOpenCall(outcomeFromScopeExit(exit)));

  const hook =
    <A>(label: string, handle: (event: A) => Effect.Effect<void>) =>
    (event: A) =>
      Runtime.runPromise(runtime)(
        handle(event).pipe(
          Effect.catchAllCause((cause) =>
            Effect.logWarning(`PostHog telemetry hook failed: ${label}`, cause),
          ),
        ),
      );

  const onStepStart = hook("onStepStart", (event: StepStartEvent) =>
    Ref.update(state, (current) => startStep(current, event.stepNumber)),
  );

  const onLanguageModelCallStart = hook("onLanguageModelCallStart", (event: CallStartEvent) =>
    Effect.gen(function* () {
      const startedAt = yield* Clock.currentTimeMillis;

      yield* Ref.update(state, (current) =>
        openModelCall(current, {
          spanId: createId(),
          startedAt,
          providerId: event.provider,
          modelId: event.modelId,
          input: modelMessagesToPostHog({
            instructions: event.instructions,
            messages: event.messages,
          }),
          tools: toolsFromAiSdkPreparedTools(event.tools),
          modelParameters: modelParametersFromCallStart(event, options.modelParameters),
        }),
      );
    }),
  );

  const onLanguageModelCallEnd = hook("onLanguageModelCallEnd", (event: CallEndEvent) =>
    Effect.gen(function* () {
      const open = yield* Ref.modify(state, (current) =>
        finishModelCall(current, toolCallIds(event.content)),
      );

      yield* Option.match(open, {
        onNone: () =>
          Effect.logDebug("PostHog telemetry received a model call end without a start"),
        onSome: (call) =>
          observability.captureGeneration(
            generationFromCallEnd({ options, trace, open: call, event }),
          ),
      });
    }),
  );

  const onToolExecutionEnd = hook("onToolExecutionEnd", (event: ToolEndEvent) =>
    Effect.gen(function* () {
      const endedAt = yield* Clock.currentTimeMillis;
      const { step } = yield* Ref.get(state);

      const parentId = yield* Ref.modify(state, (current) =>
        takeToolParent(current, event.toolCall.toolCallId),
      );

      yield* observability.captureSpan(
        spanFromToolEnd({
          options,
          trace,
          event,
          parentId: Option.getOrUndefined(parentId),
          step,
          endedAt,
        }),
      );
    }),
  );

  const onError = hook("onError", (event: unknown) =>
    Effect.gen(function* () {
      const error = errorOfEvent(event);
      if (isAbortError(error)) return yield* closeOpenCall(CANCELLED_OUTCOME);

      const open = yield* Ref.modify(state, closeModelCall);
      const endedAt = yield* Clock.currentTimeMillis;

      const captured = captureErrorFromStream(error);

      yield* Option.match(open, {
        onNone: () =>
          Effect.flatMap(Ref.get(state), ({ lastInput, step }) =>
            observability.captureSpan(
              spanFromStreamError({ options, trace, error: captured, lastInput, step }),
            ),
          ),
        onSome: (call) =>
          observability.captureGeneration(
            generationFromOutcome({
              options,
              trace,
              open: call,
              endedAt,
              outcome: { error: captured },
            }),
          ),
      });
    }),
  );

  const onAbort = hook("onAbort", () => closeOpenCall(CANCELLED_OUTCOME));

  return {
    onStepStart,
    onLanguageModelCallStart,
    onLanguageModelCallEnd,
    onToolExecutionEnd,
    onAbort,
    onError,
  } satisfies Telemetry;
});
