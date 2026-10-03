import { LanguageModel, type Prompt } from "@effect/ai";
import { OpenRouterClient, OpenRouterLanguageModel } from "@effect/ai-openrouter";
import { FetchHttpClient } from "@effect/platform";
import { Clock, Config, Effect, Layer, Schema } from "effect";
import {
  captureGenerationExit,
  type GenerationObservability,
  nextGenerationAttempt,
  openRouterCostUsd,
} from "#ai/generationObservability";

const OPENROUTER_API_URL = "https://openrouter.ai/api/v1";

export const OpenRouterLive = OpenRouterClient.layerConfig({
  apiKey: Config.redacted("AI_KEY"),
  apiUrl: Config.string("AI_BASE_URL").pipe(Config.withDefault(OPENROUTER_API_URL)),
}).pipe(Layer.provide(FetchHttpClient.layer));

export class GenerateTextError extends Schema.TaggedError<GenerateTextError>()(
  "GenerateTextError",
  {
    originalError: Schema.optional(Schema.Unknown),
  },
) {}

interface GenerateTextOptions {
  model: string;
  prompt: Prompt.RawInput;
  reasoningEffort?: ReasoningEffort;
  observability: GenerationObservability;
}

export const generateText = Effect.fn("generateText")(function* ({
  model,
  prompt,
  reasoningEffort,
  observability,
}: GenerateTextOptions) {
  const startedAt = yield* Clock.currentTimeMillis;
  const attempt = yield* nextGenerationAttempt;

  const config = reasoningEffort === undefined ? {} : { reasoning: { effort: reasoningEffort } };
  const modelParameters = {
    ...(reasoningEffort === undefined ? {} : { reasoning_effort: reasoningEffort }),
    stream: false,
  };

  return yield* LanguageModel.generateText({ prompt }).pipe(
    Effect.provide(OpenRouterLanguageModel.model(model, config)),
    Effect.onExit((exit) =>
      captureGenerationExit({
        attempt,
        exit,
        model,
        modelParameters,
        observability,
        prompt,
        startedAt,
      }),
    ),
    Effect.mapError((error) => new GenerateTextError({ originalError: error })),
  );
});

export type ReasoningEffort = "none" | "minimal" | "low" | "medium" | "high" | "xhigh";

export const REASONING_EFFORTS = [
  "none",
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
] as const satisfies readonly ReasoningEffort[];

interface GenerateObjectOptions<A, I extends Record<string, unknown>, R> {
  model: string;
  prompt: Prompt.RawInput;
  schema: Schema.Schema<A, I, R>;
  reasoningEffort?: ReasoningEffort;
  temperature?: number;
  maxOutputTokens?: number;
  providerOrder?: ReadonlyArray<string>;
  allowFallbacks?: boolean;
  observability: GenerationObservability;
}

export const generateObject = Effect.fn("generateObject")(function* <
  A,
  I extends Record<string, unknown>,
  R,
>({
  model,
  prompt,
  schema,
  reasoningEffort,
  temperature,
  maxOutputTokens,
  providerOrder,
  allowFallbacks = true,
  observability,
}: GenerateObjectOptions<A, I, R>) {
  const startedAt = yield* Clock.currentTimeMillis;
  const attempt = yield* nextGenerationAttempt;

  const config = {
    ...(reasoningEffort === undefined ? {} : { reasoning: { effort: reasoningEffort } }),
    ...(temperature === undefined ? {} : { temperature }),
    ...(maxOutputTokens === undefined ? {} : { max_tokens: maxOutputTokens }),
    ...(providerOrder === undefined
      ? {}
      : {
          provider: {
            order: [...providerOrder],
            allow_fallbacks: allowFallbacks,
            require_parameters: true,
          },
        }),
  };
  const modelParameters = {
    ...(reasoningEffort === undefined ? {} : { reasoning_effort: reasoningEffort }),
    ...(temperature === undefined ? {} : { temperature }),
    ...(maxOutputTokens === undefined ? {} : { max_tokens: maxOutputTokens }),
    response_format: "json_schema",
    stream: false,
  };

  const response = yield* LanguageModel.generateObject({ prompt, schema }).pipe(
    Effect.provide(OpenRouterLanguageModel.model(model, config)),
    Effect.onExit((exit) =>
      captureGenerationExit({
        attempt,
        exit,
        model,
        modelParameters,
        observability,
        prompt,
        startedAt,
      }),
    ),
  );

  return {
    value: response.value,
    usage: response.usage,
    costUsd: openRouterCostUsd(response.content),
  };
});
