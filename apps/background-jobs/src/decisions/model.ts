import {
  COMPOSITION_PROMPT_VERSION,
  createCompositionPrompt,
  createCompositionRepairPrompt,
  createExtractionPrompt,
  createExtractionRepairPrompt,
  type DecidedDecisionExtraction,
  type DecisionCompositionWire,
  DecisionCompositionWireSchema,
  type DecisionConversation,
  DecisionExtractionModelResponseSchema,
  type DecisionExtractionWire,
  EXTRACTION_PROMPT_VERSION,
} from "@reintersect/decisions";
import { Config, Duration, Effect, Schedule } from "effect";
import { generateObject, REASONING_EFFORTS } from "#ai";
import { modelResponseUsage } from "#decisions/modelUsage";

const DECISION_MODEL_TIMEOUT = Duration.minutes(3);
const DECISION_MODEL_RETRY_DELAY_CAP = Duration.seconds(20);
const DECISION_MODEL_RETRY_TOTAL_BUDGET = Duration.minutes(6);
export const DECISION_MODEL_RETRY_POLICY_VERSION = "2026-08-20.1";
const TRANSIENT_DECISION_MODEL_FAILURE =
  /\b(429|500|502|503|504)\b|rate.?limit|too many requests|timeout|timed out|ECONNRESET|EPIPE|socket hang up|fetch failed/i;

export const isTransientDecisionModelFailure = (error: unknown) =>
  TRANSIENT_DECISION_MODEL_FAILURE.test(String(error));

export const DECISION_MODEL_RETRY = Schedule.exponential(Duration.seconds(2)).pipe(
  Schedule.union(Schedule.spaced(DECISION_MODEL_RETRY_DELAY_CAP)),
  Schedule.jitteredWith({ min: 0.8, max: 1.2 }),
  Schedule.upTo(DECISION_MODEL_RETRY_TOTAL_BUDGET),
  Schedule.whileInput(isTransientDecisionModelFailure),
);

const extractionModel = Config.string("AI_DECISION_EXTRACTION_MODEL").pipe(
  Config.withDefault("openai/gpt-5.6-luna"),
);

const extractionReasoning = Config.literal(...REASONING_EFFORTS)(
  "AI_DECISION_EXTRACTION_REASONING",
).pipe(Config.withDefault("medium"));

const compositionModel = Config.string("AI_DECISION_COMPOSITION_MODEL").pipe(
  Config.withDefault("anthropic/claude-sonnet-5"),
);

const compositionReasoning = Config.literal(...REASONING_EFFORTS)(
  "AI_DECISION_COMPOSITION_REASONING",
).pipe(Config.withDefault("medium"));

interface AnnotateModelResponseOptions {
  readonly attempt: "initial" | "repair";
  readonly model: string;
  readonly promptVersion: string;
  readonly reasoningEffort: (typeof REASONING_EFFORTS)[number];
  readonly stage: "composition" | "extraction";
  readonly usage: ReturnType<typeof modelResponseUsage>;
}

const annotateModelResponse = ({
  attempt,
  model,
  promptVersion,
  reasoningEffort,
  stage,
  usage,
}: AnnotateModelResponseOptions) =>
  Effect.annotateCurrentSpan({
    "decision.model.attempt": attempt,
    "decision.model.cached_input_tokens": usage.cachedInputTokens,
    "decision.model.calls": usage.calls,
    "decision.model.input_tokens": usage.inputTokens,
    "decision.model.name": model,
    "decision.model.output_tokens": usage.outputTokens,
    "decision.model.prompt_version": promptVersion,
    "decision.model.reasoning_effort": reasoningEffort,
    "decision.model.reasoning_tokens": usage.reasoningTokens,
    "decision.model.stage": stage,
    "decision.model.total_tokens": usage.totalTokens,
    ...(usage.costUsd === null ? {} : { "decision.model.cost_usd": usage.costUsd }),
  });

export const decisionExtractionModelMetadata = Effect.all({
  model: extractionModel,
  reasoningEffort: extractionReasoning,
});

export const decisionCompositionModelMetadata = Effect.all({
  model: compositionModel,
  reasoningEffort: compositionReasoning,
});

export const extractDecision = Effect.fn("decision.extract")(function* (
  conversation: DecisionConversation,
) {
  const model = yield* extractionModel;
  const reasoningEffort = yield* extractionReasoning;

  const response = yield* generateObject({
    model,
    prompt: createExtractionPrompt(conversation),
    schema: DecisionExtractionModelResponseSchema,
    reasoningEffort,
  }).pipe(Effect.timeout(DECISION_MODEL_TIMEOUT), Effect.retry(DECISION_MODEL_RETRY));
  const usage = modelResponseUsage(response.usage, response.costUsd);

  yield* annotateModelResponse({
    attempt: "initial",
    model,
    promptVersion: EXTRACTION_PROMPT_VERSION,
    reasoningEffort,
    stage: "extraction",
    usage,
  });

  return {
    model,
    promptVersion: EXTRACTION_PROMPT_VERSION,
    reasoningEffort,
    usage,
    extraction: response.value.extraction,
  };
});

interface RepairDecisionExtractionOptions {
  conversation: DecisionConversation;
  invalidExtraction: DecisionExtractionWire;
  validationError: string;
}

export const repairDecisionExtraction = Effect.fn("decision.extract.repair")(function* (
  options: RepairDecisionExtractionOptions,
) {
  const model = yield* extractionModel;
  const reasoningEffort = yield* extractionReasoning;

  const response = yield* generateObject({
    model,
    prompt: createExtractionRepairPrompt(options),
    schema: DecisionExtractionModelResponseSchema,
    reasoningEffort,
  }).pipe(Effect.timeout(DECISION_MODEL_TIMEOUT), Effect.retry(DECISION_MODEL_RETRY));
  const usage = modelResponseUsage(response.usage, response.costUsd);

  yield* annotateModelResponse({
    attempt: "repair",
    model,
    promptVersion: EXTRACTION_PROMPT_VERSION,
    reasoningEffort,
    stage: "extraction",
    usage,
  });

  return {
    model,
    promptVersion: EXTRACTION_PROMPT_VERSION,
    reasoningEffort,
    usage,
    extraction: response.value.extraction,
  };
});

export const composeDecision = Effect.fn("decision.compose")(function* (
  extraction: DecidedDecisionExtraction,
) {
  const model = yield* compositionModel;
  const reasoningEffort = yield* compositionReasoning;
  const response = yield* generateObject({
    model,
    prompt: createCompositionPrompt(extraction),
    reasoningEffort,
    schema: DecisionCompositionWireSchema,
  }).pipe(Effect.timeout(DECISION_MODEL_TIMEOUT), Effect.retry(DECISION_MODEL_RETRY));
  const usage = modelResponseUsage(response.usage, response.costUsd);

  yield* annotateModelResponse({
    attempt: "initial",
    model,
    promptVersion: COMPOSITION_PROMPT_VERSION,
    reasoningEffort,
    stage: "composition",
    usage,
  });

  return {
    model,
    promptVersion: COMPOSITION_PROMPT_VERSION,
    reasoningEffort,
    usage,
    composition: response.value,
  };
});

interface RepairDecisionCompositionOptions {
  extraction: DecidedDecisionExtraction;
  invalidComposition: DecisionCompositionWire;
  validationError: string;
}

export const repairDecisionComposition = Effect.fn("decision.compose.repair")(function* (
  options: RepairDecisionCompositionOptions,
) {
  const model = yield* compositionModel;
  const reasoningEffort = yield* compositionReasoning;
  const response = yield* generateObject({
    model,
    prompt: createCompositionRepairPrompt(options),
    reasoningEffort,
    schema: DecisionCompositionWireSchema,
  }).pipe(Effect.timeout(DECISION_MODEL_TIMEOUT), Effect.retry(DECISION_MODEL_RETRY));
  const usage = modelResponseUsage(response.usage, response.costUsd);

  yield* annotateModelResponse({
    attempt: "repair",
    model,
    promptVersion: COMPOSITION_PROMPT_VERSION,
    reasoningEffort,
    stage: "composition",
    usage,
  });

  return {
    model,
    promptVersion: COMPOSITION_PROMPT_VERSION,
    reasoningEffort,
    usage,
    composition: response.value,
  };
});
