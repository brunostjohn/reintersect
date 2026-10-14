import type { EventMessage } from "posthog-node";
import type {
  AiCaptureError,
  AiObservabilitySettings,
  AiOutcome,
  AiTraceContext,
  CaptureEmbeddingOptions,
  CaptureGenerationOptions,
  CaptureSpanOptions,
  CaptureTraceOptions,
} from "#services/aiObservability/types";
import { createId } from "@paralleldrive/cuid2";
import { AI_LIB, AI_LIB_VERSION } from "#services/aiObservability/config";
import { costProperties, providerRoute } from "#services/aiObservability/cost";
import {
  boundedState,
  fitMessagesToBudget,
  GENERATION_INPUT_BUDGET_BYTES,
  GENERATION_OUTPUT_BUDGET_BYTES,
  truncateString,
} from "#services/aiObservability/payloadBudget";
import { fitToolsToBudget } from "#services/aiObservability/tools";
import { usageProperties } from "#services/aiObservability/usage";
import { analyticsAppVersion, analyticsEnvironment } from "#services/analytics/utils";

const MS_PER_SECOND = 1000;
const DEFAULT_GENERATION_SPAN_NAME = "generation";
const DEFAULT_EMBEDDING_SPAN_NAME = "embedding";
const HTTP_OK = 200;
const HTTP_SERVER_ERROR = 500;

type Properties = Record<string, unknown>;

type AiEventName = "$ai_generation" | "$ai_embedding" | "$ai_span" | "$ai_trace";

const seconds = (milliseconds: number) => milliseconds / MS_PER_SECOND;

const defined = (entries: Properties): Properties =>
  Object.fromEntries(Object.entries(entries).filter(([, value]) => value !== undefined));

interface EventContext {
  readonly trace: AiTraceContext;
  readonly settings: AiObservabilitySettings;
}

const commonProperties = ({ trace }: EventContext): Properties =>
  defined({
    $ai_trace_id: trace.traceId,
    $ai_session_id: trace.sessionId,
    $session_id: trace.replaySessionId,
    $ai_lib: AI_LIB,
    $ai_lib_version: AI_LIB_VERSION,
    source: trace.source,
    environment: analyticsEnvironment,
    app_version: analyticsAppVersion,
    $process_person_profile: trace.distinctId === undefined ? false : undefined,
    ...trace.properties,
  });

const errorValue = (error: AiCaptureError, privacyMode: boolean) =>
  defined({
    tag: error.tag,
    status: error.status,
    message: privacyMode ? undefined : truncateString(error.message),
  });

const outcomeProperties = (outcome: AiOutcome, { settings }: EventContext): Properties =>
  defined({
    $ai_is_error: outcome.error !== undefined,
    $ai_error:
      outcome.error === undefined ? undefined : errorValue(outcome.error, settings.privacyMode),
    $ai_error_type: outcome.error?.tag,
    cancelled: outcome.cancelled === true ? true : undefined,
  });

const outcomeLabel = (outcome: AiOutcome) => {
  if (outcome.cancelled === true) return "cancelled";
  return outcome.error === undefined ? "responded" : "failed";
};

interface States {
  readonly input: unknown;
  readonly output: unknown;
}

const stateProperties = ({ settings }: EventContext, states: States): Properties =>
  settings.privacyMode
    ? {}
    : defined({
        $ai_input_state: boundedState(states.input),
        $ai_output_state: boundedState(states.output),
      });

interface BuildEventOptions {
  readonly event: AiEventName;
  readonly trace: AiTraceContext;
  readonly startedAt?: number | undefined;
  readonly properties: Properties;
}

const buildEvent = ({ event, trace, startedAt, properties }: BuildEventOptions): EventMessage => ({
  distinctId: trace.distinctId ?? trace.traceId,
  event,
  ...(Object.keys(trace.groups).length === 0 ? {} : { groups: { ...trace.groups } }),
  ...(startedAt === undefined ? {} : { timestamp: new Date(startedAt) }),
  properties,
});

const httpStatus = (options: Pick<CaptureGenerationOptions, "httpStatus" | keyof AiOutcome>) => {
  if (options.httpStatus !== undefined) return options.httpStatus;
  if (options.cancelled === true) return undefined;
  return options.error === undefined ? HTTP_OK : (options.error.status ?? HTTP_SERVER_ERROR);
};

const generationContent = (
  options: CaptureGenerationOptions,
  { settings }: EventContext,
): Properties =>
  settings.privacyMode
    ? {}
    : defined({
        $ai_input: fitMessagesToBudget(options.input, GENERATION_INPUT_BUDGET_BYTES),
        $ai_output_choices:
          options.output === undefined
            ? undefined
            : fitMessagesToBudget(options.output, GENERATION_OUTPUT_BUDGET_BYTES),
        reasoning:
          options.reasoningText === undefined ? undefined : truncateString(options.reasoningText),
      });

interface BuildGenerationEventOptions extends EventContext {
  readonly options: CaptureGenerationOptions;
}

export const buildGenerationEvent = ({
  options,
  trace,
  settings,
}: BuildGenerationEventOptions): EventMessage => {
  const context = { trace, settings };
  const route = providerRoute(options.modelProvider);
  const tools = options.tools === undefined ? undefined : fitToolsToBudget(options.tools);

  return buildEvent({
    event: "$ai_generation",
    trace,
    startedAt: options.startedAt,
    properties: {
      ...commonProperties(context),
      ...defined({
        $ai_span_id: options.spanId ?? createId(),
        $ai_span_name: options.spanName ?? DEFAULT_GENERATION_SPAN_NAME,
        $ai_parent_id: trace.parentId ?? trace.traceId,
        $ai_model: options.model,
        $ai_provider: route.provider,
        $ai_base_url: route.baseUrl,
        $ai_request_url: options.requestUrl,
        $ai_latency: seconds(options.latencyMs),
        $ai_time_to_first_token:
          options.timeToFirstTokenMs === undefined
            ? undefined
            : seconds(options.timeToFirstTokenMs),
        $ai_http_status: httpStatus(options),
        $ai_stop_reason: options.stopReason,
        $ai_tools: tools?.tools,
        tools_truncated: tools?.truncated === true ? true : undefined,
        $ai_model_parameters: options.modelParameters,
        $ai_prompt_name: options.prompt?.name,
        $ai_prompt_version: options.prompt?.version,
        model_provider: options.modelProvider,
      }),
      ...usageProperties(options.usage),
      ...costProperties({ costPolicy: route.costPolicy, totalCostUsd: options.totalCostUsd }),
      ...outcomeProperties(options, context),
      ...generationContent(options, context),
      ...options.properties,
    },
  });
};

interface BuildEmbeddingEventOptions extends EventContext {
  readonly options: CaptureEmbeddingOptions;
}

export const buildEmbeddingEvent = ({
  options,
  trace,
  settings,
}: BuildEmbeddingEventOptions): EventMessage => {
  const context = { trace, settings };
  const route = providerRoute(options.modelProvider);

  return buildEvent({
    event: "$ai_embedding",
    trace,
    startedAt: options.startedAt,
    properties: {
      ...commonProperties(context),
      ...defined({
        $ai_span_id: options.spanId ?? createId(),
        $ai_span_name: options.spanName ?? DEFAULT_EMBEDDING_SPAN_NAME,
        $ai_parent_id: trace.parentId ?? trace.traceId,
        $ai_model: options.model,
        $ai_provider: route.provider,
        $ai_base_url: route.baseUrl,
        $ai_request_url: options.requestUrl,
        $ai_latency: seconds(options.latencyMs),
        $ai_http_status: httpStatus(options),
        $ai_input_tokens: options.inputTokens ?? 0,
        embedding_input_count: options.inputCount,
        embedding_dimensions: options.dimensions,
        model_provider: options.modelProvider,
      }),
      ...costProperties({ costPolicy: route.costPolicy, totalCostUsd: options.totalCostUsd }),
      ...outcomeProperties(options, context),
      ...options.properties,
    },
  });
};

interface BuildSpanEventOptions extends EventContext {
  readonly options: CaptureSpanOptions;
}

export const buildSpanEvent = ({
  options,
  trace,
  settings,
}: BuildSpanEventOptions): EventMessage => {
  const context = { trace, settings };

  return buildEvent({
    event: "$ai_span",
    trace,
    startedAt: options.startedAt,
    properties: {
      ...commonProperties(context),
      ...defined({
        $ai_span_id: options.spanId ?? createId(),
        $ai_span_name: options.name,
        $ai_parent_id: options.parentId ?? trace.parentId ?? trace.traceId,
        $ai_latency: seconds(options.latencyMs),
      }),
      ...stateProperties(context, { input: options.input, output: options.output }),
      ...outcomeProperties(options, context),
      ...options.properties,
    },
  });
};

interface BuildTraceEventOptions {
  readonly options: CaptureTraceOptions;
  readonly settings: AiObservabilitySettings;
}

export const buildTraceEvent = ({ options, settings }: BuildTraceEventOptions): EventMessage => {
  const { trace } = options;
  const context = { trace, settings };

  return buildEvent({
    event: "$ai_trace",
    trace,
    startedAt: trace.startedAt,
    properties: {
      ...commonProperties(context),
      ...defined({
        $ai_span_name: trace.name,
        $ai_latency: seconds(options.latencyMs),
        outcome: outcomeLabel(options),
      }),
      ...stateProperties(context, { input: options.input ?? trace.input, output: options.output }),
      ...outcomeProperties(options, context),
      ...options.properties,
    },
  });
};
