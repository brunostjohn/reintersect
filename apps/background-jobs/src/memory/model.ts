import type {
  MemoryExtractionWire,
  MemoryModelInput,
  MemorySourceMode,
} from "@reintersect/agent-memory";
import type { MemoryExtractionPrompt } from "@reintersect/agent-memory/prompts";
import type { AgentMemoryExtractionTrigger } from "@reintersect/effect/services";
import type { MemoryGenerationCall } from "#memory/observability";
import type { MemoryModelRoute, MemorySubscriptionFallbackReason } from "#memory/types";
import { EXTRACTION_PROMPT_VERSION, MemoryExtractionWireSchema } from "@reintersect/agent-memory";
import {
  createMemoryExtractionPrompt,
  createMemoryExtractionRepairPrompt,
} from "@reintersect/agent-memory/prompts";
import { usageFromEffectAi } from "@reintersect/effect/services";
import { Config, Duration, Effect } from "effect";
import { generateObject, REASONING_EFFORTS } from "#ai";
import { makeModelRetrySchedule, withModelRetry } from "#ai/modelResilience";
import {
  MEMORY_MODEL_RETRY_BASE,
  MEMORY_MODEL_RETRY_DELAY_CAP,
  MEMORY_MODEL_RETRY_TOTAL_BUDGET,
} from "#memory/modelRetry";
import { memoryGenerationObservability } from "#memory/observability";
import { OPENROUTER_ROUTE } from "#memory/route";
import { generateSubscriptionMemoryExtraction } from "#memory/subscriptionExtraction";

const DEFAULT_MEMORY_MODEL = "openai/gpt-6-luna:floor";

const decisionExtractionModel = Config.string("AI_DECISION_EXTRACTION_MODEL");

const extractionModel = Config.string("AI_MEMORY_EXTRACTION_MODEL").pipe(
  Config.orElse(() => decisionExtractionModel),
  Config.withDefault(DEFAULT_MEMORY_MODEL),
);

const extractionReasoning = Config.literal(...REASONING_EFFORTS)(
  "AI_MEMORY_EXTRACTION_REASONING",
).pipe(Config.withDefault("medium"));

const connectorExtractionModel = Config.string("AI_MEMORY_CONNECTOR_EXTRACTION_MODEL").pipe(
  Config.withDefault(DEFAULT_MEMORY_MODEL),
);

const chatImportMemoryModel = Config.string("AI_SLACK_IMPORT_MEMORY_MODEL").pipe(
  Config.withDefault(DEFAULT_MEMORY_MODEL),
);

const summaryModel = Config.string("AI_MEMORY_SUMMARY_MODEL").pipe(
  Config.orElse(() => decisionExtractionModel),
  Config.withDefault(DEFAULT_MEMORY_MODEL),
);

const summaryReasoning = Config.literal(...REASONING_EFFORTS)("AI_MEMORY_SUMMARY_REASONING").pipe(
  Config.withDefault("low"),
);

const MEMORY_MODEL_RETRY = makeModelRetrySchedule({
  base: MEMORY_MODEL_RETRY_BASE,
  delayCap: MEMORY_MODEL_RETRY_DELAY_CAP,
  totalBudget: MEMORY_MODEL_RETRY_TOTAL_BUDGET,
});

const withMemoryExtractionRetry = withModelRetry(MEMORY_MODEL_RETRY);

export const withMemorySummaryRetry = withModelRetry(MEMORY_MODEL_RETRY);

export const memoryExtractionModelMetadata = Effect.all({
  model: extractionModel,
  reasoningEffort: extractionReasoning,
});

export const memorySummaryModelMetadata = Effect.all({
  model: summaryModel,
  reasoningEffort: summaryReasoning,
});

export const connectorMemoryRoute = Effect.map(
  connectorExtractionModel,
  (model): MemoryModelRoute => ({ kind: "openrouter", model }),
);

export const chatImportMemoryRoute = Effect.map(
  chatImportMemoryModel,
  (model): MemoryModelRoute => ({ kind: "openrouter", model }),
);

interface GenerateMemoryExtractionOptions {
  readonly call: MemoryGenerationCall;
  readonly mode: MemorySourceMode;
  readonly prompt: MemoryExtractionPrompt;
  readonly route: MemoryModelRoute;
  readonly trigger?: AgentMemoryExtractionTrigger;
}

interface GenerateOpenRouterExtractionOptions extends GenerateMemoryExtractionOptions {
  readonly route: Extract<MemoryModelRoute, { readonly kind: "openrouter" }>;
  readonly fallbackReason: MemorySubscriptionFallbackReason | undefined;
}

const generateOpenRouterMemoryExtraction = Effect.fn("memory.extraction.openRouter")(function* ({
  call,
  fallbackReason,
  mode,
  prompt,
  route,
  trigger,
}: GenerateOpenRouterExtractionOptions) {
  const metadata = yield* memoryExtractionModelMetadata;

  const model = route.model ?? metadata.model;
  const reasoningEffort = route.reasoningEffort ?? metadata.reasoningEffort;
  const extractionMode = mode.personalExtraction ? "personal" : "work";
  const [elapsed, response] = yield* Effect.timed(
    generateObject({
      model,
      prompt: {
        prefix: prompt.instructions,
        suffix: prompt.input,
        cache: {
          key: `memory-extraction:${EXTRACTION_PROMPT_VERSION}:${mode.sourceKind}:${extractionMode}`,
          ttl: "30m",
        },
      },
      schema: MemoryExtractionWireSchema,
      reasoningEffort,
      observability: memoryGenerationObservability({
        stage: "extraction",
        call,
        promptVersion: EXTRACTION_PROMPT_VERSION,
        reasoningEffort,
        mode: extractionMode,
        sourceKind: mode.sourceKind,
        trigger,
      }),
    }).pipe(withMemoryExtractionRetry),
  );

  return {
    call,
    route: "openrouter" as const,
    provider: "OpenRouter" as const,
    model,
    reasoningEffort,
    usage: usageFromEffectAi(response.usage),
    costUsd: response.costUsd,
    durationMs: Duration.toMillis(elapsed),
    fallbackReason,
    promptVersion: EXTRACTION_PROMPT_VERSION,
    wire: response.value,
  };
});

const generateMemoryExtraction = Effect.fn("memory.extraction.generate")(function* ({
  call,
  mode,
  prompt,
  route,
  trigger,
}: GenerateMemoryExtractionOptions) {
  if (route.kind === "openrouter") {
    return yield* generateOpenRouterMemoryExtraction({
      call,
      fallbackReason: undefined,
      mode,
      prompt,
      route,
      trigger,
    });
  }

  return yield* generateSubscriptionMemoryExtraction({ call, mode, prompt, route, trigger }).pipe(
    Effect.provide(route.services),
    Effect.catchTag("MemorySubscriptionCallFailed", ({ reason }) =>
      generateOpenRouterMemoryExtraction({
        call,
        fallbackReason: reason,
        mode,
        prompt,
        route: OPENROUTER_ROUTE,
        trigger,
      }),
    ),
  );
});

export interface ExtractMemoriesOptions {
  readonly mode: MemorySourceMode;
  readonly modelInput: MemoryModelInput;
  readonly route: MemoryModelRoute;
  readonly trigger?: AgentMemoryExtractionTrigger;
}

export const extractMemories = Effect.fn("memory.extraction.initial")(
  ({ mode, modelInput, route, trigger }: ExtractMemoriesOptions) =>
    generateMemoryExtraction({
      call: "initial",
      mode,
      prompt: createMemoryExtractionPrompt({ mode, modelInput }),
      route,
      trigger,
    }),
);

export interface RepairMemoryExtractionOptions extends ExtractMemoriesOptions {
  readonly invalidExtraction: MemoryExtractionWire;
  readonly validationError: string;
}

export const repairMemoryExtraction = Effect.fn("memory.extraction.repair")(
  ({
    invalidExtraction,
    mode,
    modelInput,
    route,
    trigger,
    validationError,
  }: RepairMemoryExtractionOptions) =>
    generateMemoryExtraction({
      call: "repair",
      mode,
      prompt: createMemoryExtractionRepairPrompt({
        invalidExtraction,
        mode,
        modelInput,
        validationError,
      }),
      route,
      trigger,
    }),
);
