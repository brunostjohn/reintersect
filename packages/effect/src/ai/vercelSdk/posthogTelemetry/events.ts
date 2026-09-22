import type {
  InferTelemetryEvent,
  LanguageModelCallEndEvent,
  LanguageModelCallStartEvent,
  ToolExecutionEndEvent,
} from "ai";
import type {
  AiCaptureError,
  AiEventProperties,
  AiModelParameters,
  AiOutcome,
  AiScalar,
  AiTraceContext,
  CaptureGenerationOptions,
  CaptureSpanOptions,
  PostHogMessage,
} from "#services/aiObservability/index";
import type { OpenModelCall, PostHogTelemetryOptions } from "./types";
import { RetryError } from "ai";
import { Array, Cause, Exit, Match, Option, Predicate, Record } from "effect";
import { AiGenerationError } from "#errors/index";
import {
  boundedToolState,
  captureErrorFromUnknown,
  contentPartsReasoningText,
  contentPartsToPostHogChoices,
  outcomeFromCause,
  TOOL_INPUT_BUDGET_BYTES,
  TOOL_OUTPUT_BUDGET_BYTES,
  usageFromAiSdk,
} from "#services/aiObservability/index";

export type CallStartEvent = InferTelemetryEvent<LanguageModelCallStartEvent>;
export type CallEndEvent = InferTelemetryEvent<LanguageModelCallEndEvent>;
export type ToolEndEvent = InferTelemetryEvent<ToolExecutionEndEvent>;

export const STREAM_ERROR_SPAN_NAME = "model_stream_error";

const reasoningEffortOf = (reasoning: unknown) => {
  if (Predicate.isString(reasoning)) return reasoning;
  return Predicate.hasProperty(reasoning, "effort") && Predicate.isString(reasoning.effort)
    ? reasoning.effort
    : undefined;
};

export const modelParametersFromCallStart = (
  event: CallStartEvent,
  overrides: AiModelParameters | undefined,
): AiModelParameters =>
  Record.filter(
    {
      temperature: event.temperature,
      max_tokens: event.maxOutputTokens,
      top_p: event.topP,
      top_k: event.topK,
      presence_penalty: event.presencePenalty,
      frequency_penalty: event.frequencyPenalty,
      seed: event.seed,
      stop_sequences: event.stopSequences?.join(","),
      reasoning_effort: reasoningEffortOf(event.reasoning),
      stream: true,
      ...overrides,
    } satisfies Record<string, AiScalar>,
    Predicate.isNotUndefined,
  );

export const toolCallIds = (content: CallEndEvent["content"]) =>
  Array.filterMap(content, (part) =>
    part.type === "tool-call" ? Option.some(part.toolCallId) : Option.none(),
  );

interface GenerationContext {
  readonly options: PostHogTelemetryOptions;
  readonly trace: AiTraceContext | undefined;
  readonly open: OpenModelCall;
}

const generationBase = ({ options, trace, open }: GenerationContext) => ({
  trace,
  model: open.modelId,
  modelProvider: options.modelProvider,
  providerId: open.providerId,
  input: open.input,
  startedAt: open.startedAt,
  tools: open.tools,
  modelParameters: open.modelParameters,
  prompt: options.prompt,
  spanId: open.spanId,
  spanName: options.spanName,
});

const generationProperties = (
  { options, open }: GenerationContext,
  extra: AiEventProperties,
): AiEventProperties => ({
  ...options.properties,
  step: open.step,
  provider_retries: open.providerRetries,
  ...extra,
});

interface GenerationFromCallEndOptions extends GenerationContext {
  readonly event: CallEndEvent;
}

export const generationFromCallEnd = (
  context: GenerationFromCallEndOptions,
): CaptureGenerationOptions => {
  const { event } = context;

  return {
    ...generationBase(context),
    output: contentPartsToPostHogChoices(event.content),
    usage: usageFromAiSdk(event.usage),
    latencyMs: event.performance.responseTimeMs,
    timeToFirstTokenMs: event.performance.timeToFirstOutputMs,
    stopReason: event.finishReason,
    reasoningText: contentPartsReasoningText(event.content),
    properties: generationProperties(context, {
      function_id: event.functionId,
      response_id: event.responseId,
    }),
  };
};

interface GenerationFromOutcomeOptions extends GenerationContext {
  readonly outcome: AiOutcome;
  readonly endedAt: number;
  readonly properties?: AiEventProperties | undefined;
}

export const generationFromOutcome = (
  context: GenerationFromOutcomeOptions,
): CaptureGenerationOptions => ({
  ...generationBase(context),
  latencyMs: context.endedAt - context.open.startedAt,
  properties: generationProperties(context, context.properties ?? {}),
  ...context.outcome,
});

interface SpanFromToolEndOptions {
  readonly options: PostHogTelemetryOptions;
  readonly trace: AiTraceContext | undefined;
  readonly event: ToolEndEvent;
  readonly parentId: string | undefined;
  readonly step: number;
  readonly endedAt: number;
}

const toolResultProperties = (toolOutput: ToolEndEvent["toolOutput"]): AiEventProperties =>
  Match.value(toolOutput).pipe(
    Match.when({ type: "tool-result" }, ({ output }) => ({
      tool_output: boundedToolState(output, TOOL_OUTPUT_BUDGET_BYTES),
    })),
    Match.when({ type: "tool-error" }, ({ error }) => ({
      tool_error_code: captureErrorFromUnknown(error).tag ?? "unknown",
    })),
    Match.orElse((): AiEventProperties => ({})),
  );

export const spanFromToolEnd = ({
  options,
  trace,
  event,
  parentId,
  step,
  endedAt,
}: SpanFromToolEndOptions): CaptureSpanOptions => {
  const { toolCall, toolOutput } = event;

  return {
    trace,
    name: toolCall.toolName,
    spanId: toolCall.toolCallId,
    parentId,
    input: toolCall.input,
    output: toolOutput.type === "tool-result" ? toolOutput.output : undefined,
    error: toolOutput.type === "tool-error" ? captureErrorFromUnknown(toolOutput.error) : undefined,
    latencyMs: event.toolExecutionMs,
    startedAt: endedAt - event.toolExecutionMs,
    properties: {
      ...options.properties,
      step,
      tool_dynamic: toolCall.dynamic === true,
      tool_connector: options.isConnectorTool?.(toolCall.toolName) ?? false,
      tool_input: boundedToolState(toolCall.input, TOOL_INPUT_BUDGET_BYTES),
      ...toolResultProperties(toolOutput),
    },
  };
};

interface SpanFromStreamErrorOptions {
  readonly options: PostHogTelemetryOptions;
  readonly trace: AiTraceContext | undefined;
  readonly error: AiCaptureError;
  readonly lastInput: ReadonlyArray<PostHogMessage>;
  readonly step: number;
}

export const spanFromStreamError = ({
  options,
  trace,
  error,
  lastInput,
  step,
}: SpanFromStreamErrorOptions): CaptureSpanOptions => ({
  trace,
  name: STREAM_ERROR_SPAN_NAME,
  input: lastInput,
  latencyMs: 0,
  error,
  properties: { ...options.properties, step },
});

export const errorOfEvent = (event: unknown): unknown =>
  Predicate.hasProperty(event, "error") ? event.error : event;

const originalErrorOf = (cause: object) =>
  Predicate.hasProperty(cause, "originalError") && Option.isOption(cause.originalError)
    ? Option.getOrUndefined(cause.originalError)
    : undefined;

const generationCauseError = (error: AiGenerationError): AiCaptureError => {
  const captured = captureErrorFromUnknown(error.cause);
  const originalStatus = Option.flatMapNullable(
    Option.fromNullable(originalErrorOf(error.cause)),
    (original) => captureErrorFromUnknown(original).status,
  );

  return { ...captured, status: captured.status ?? Option.getOrUndefined(originalStatus) };
};

export const captureErrorFromStream = (error: unknown): AiCaptureError => {
  if (RetryError.isInstance(error)) return captureErrorFromStream(error.lastError);
  if (error instanceof AiGenerationError) return generationCauseError(error);

  return captureErrorFromUnknown(error);
};

export interface ClosedOutcome {
  readonly outcome: AiOutcome;
  readonly properties: AiEventProperties;
}

export const CANCELLED_OUTCOME: ClosedOutcome = {
  outcome: { cancelled: true },
  properties: { aborted: true },
};

export const outcomeFromScopeExit = (exit: Exit.Exit<unknown, unknown>): ClosedOutcome =>
  Exit.match(exit, {
    onSuccess: () => CANCELLED_OUTCOME,
    onFailure: (cause) => {
      if (Cause.isInterruptedOnly(cause)) return CANCELLED_OUTCOME;

      return {
        outcome: Option.match(Cause.failureOption(cause), {
          onNone: () => outcomeFromCause(cause),
          onSome: (failure) => ({ error: captureErrorFromStream(failure) }),
        }),
        properties: {},
      };
    },
  });
