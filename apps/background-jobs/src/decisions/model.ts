import {
  COMPOSITION_PROMPT_VERSION,
  createCompositionPrompt,
  createCompositionRepairPrompt,
  createExtractionPrompt,
  createExtractionRepairPrompt,
  DECISION_PIPELINE_VERSION,
  DecisionCompositionContext,
  type DecisionCompositionModelOutput,
  DecisionCompositionModelOutputSchema,
  DecisionExtractionContext,
  DecisionExtractionModelResponseSchema,
  type DecisionExtractionWire,
  EXTRACTION_PROMPT_VERSION,
} from "@reintersect/decisions";
import { Config, Duration, Effect, Option, Schedule, type Schema } from "effect";
import { generateObject, REASONING_EFFORTS, type ReasoningEffort } from "#ai";
import { countGenerationAttempts, type GenerationObservability } from "#ai/generationObservability";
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

const withDecisionModelRetry = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(
    Effect.timeout(DECISION_MODEL_TIMEOUT),
    Effect.retry(DECISION_MODEL_RETRY),
    countGenerationAttempts,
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

const compositionTemperature = Config.option(Config.number("AI_DECISION_COMPOSITION_TEMPERATURE"));

type DecisionStage = "composition" | "extraction";
type DecisionCall = "initial" | "repair";

const STAGE_MODELS = {
  extraction: {
    model: extractionModel,
    reasoningEffort: extractionReasoning,
    temperature: Config.succeed(Option.none<number>()),
    promptVersion: EXTRACTION_PROMPT_VERSION,
  },
  composition: {
    model: compositionModel,
    reasoningEffort: compositionReasoning,
    temperature: compositionTemperature,
    promptVersion: COMPOSITION_PROMPT_VERSION,
  },
};

interface DecisionGenerationObservabilityOptions {
  readonly stage: DecisionStage;
  readonly call: DecisionCall;
  readonly promptVersion: string;
  readonly reasoningEffort: ReasoningEffort;
}

export const decisionGenerationObservability = ({
  stage,
  call,
  promptVersion,
  reasoningEffort,
}: DecisionGenerationObservabilityOptions): GenerationObservability => ({
  spanName: `decision_${stage}_${call}`,
  prompt: { name: `decision-${stage}-${call}`, version: promptVersion },
  properties: {
    feature: "decisions",
    decision_stage: stage,
    decision_call: call,
    reasoning_effort: reasoningEffort,
    pipeline_version: DECISION_PIPELINE_VERSION,
    retry_policy_version: DECISION_MODEL_RETRY_POLICY_VERSION,
  },
});

interface AnnotateModelResponseOptions {
  readonly attempt: DecisionCall;
  readonly model: string;
  readonly promptVersion: string;
  readonly reasoningEffort: ReasoningEffort;
  readonly stage: DecisionStage;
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

interface GenerateDecisionStageOptions<A, I extends Record<string, unknown>, R> {
  readonly stage: DecisionStage;
  readonly call: DecisionCall;
  readonly prompt: string;
  readonly schema: Schema.Schema<A, I, R>;
}

const generateDecisionStage = <A, I extends Record<string, unknown>, R>({
  stage,
  call,
  prompt,
  schema,
}: GenerateDecisionStageOptions<A, I, R>) =>
  Effect.gen(function* () {
    const stageModel = STAGE_MODELS[stage];
    const model = yield* stageModel.model;
    const reasoningEffort = yield* stageModel.reasoningEffort;
    const temperature = yield* stageModel.temperature;

    const { promptVersion } = stageModel;
    const response = yield* generateObject({
      model,
      prompt,
      schema,
      reasoningEffort,
      temperature: Option.getOrUndefined(temperature),
      observability: decisionGenerationObservability({
        stage,
        call,
        promptVersion,
        reasoningEffort,
      }),
    }).pipe(withDecisionModelRetry);
    const usage = modelResponseUsage(response.usage, response.costUsd);

    yield* annotateModelResponse({
      attempt: call,
      model,
      promptVersion,
      reasoningEffort,
      stage,
      usage,
    });

    return { model, promptVersion, reasoningEffort, usage, value: response.value };
  });

export const extractDecision = Effect.gen(function* () {
  const prepared = yield* DecisionExtractionContext;
  const { value, ...generated } = yield* generateDecisionStage({
    stage: "extraction",
    call: "initial",
    prompt: createExtractionPrompt(prepared),
    schema: DecisionExtractionModelResponseSchema,
  });

  return { ...generated, extraction: value.extraction };
});

interface RepairDecisionExtractionOptions {
  invalidExtraction: DecisionExtractionWire;
  validationError: string;
}

export const repairDecisionExtraction = Effect.fn("decision.extract.repair")(function* (
  options: RepairDecisionExtractionOptions,
) {
  const prepared = yield* DecisionExtractionContext;
  const { value, ...generated } = yield* generateDecisionStage({
    stage: "extraction",
    call: "repair",
    prompt: createExtractionRepairPrompt({ ...options, prepared }),
    schema: DecisionExtractionModelResponseSchema,
  });

  return { ...generated, extraction: value.extraction };
});

export const composeDecision = Effect.gen(function* () {
  const prepared = yield* DecisionCompositionContext;
  const { value, ...generated } = yield* generateDecisionStage({
    stage: "composition",
    call: "initial",
    prompt: createCompositionPrompt(prepared),
    schema: DecisionCompositionModelOutputSchema,
  });

  return { ...generated, composition: value };
});

interface RepairDecisionCompositionOptions {
  invalidComposition: DecisionCompositionModelOutput;
  validationError: string;
}

export const repairDecisionComposition = Effect.fn("decision.compose.repair")(function* (
  options: RepairDecisionCompositionOptions,
) {
  const prepared = yield* DecisionCompositionContext;
  const { value, ...generated } = yield* generateDecisionStage({
    stage: "composition",
    call: "repair",
    prompt: createCompositionRepairPrompt({ ...options, prepared }),
    schema: DecisionCompositionModelOutputSchema,
  });

  return { ...generated, composition: value };
});
