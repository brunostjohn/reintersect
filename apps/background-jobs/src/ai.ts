import { createHash } from "node:crypto";
import { LanguageModel, Prompt } from "@effect/ai";
import { OpenRouterClient, OpenRouterLanguageModel } from "@effect/ai-openrouter";
import { FetchHttpClient } from "@effect/platform";
import { Array, Clock, Config, Effect, Layer, Predicate, Schema } from "effect";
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

type PromptCacheTtl = "30m";

interface PromptCache {
  readonly key: string;
  readonly ttl: PromptCacheTtl;
}

interface CacheablePrompt {
  readonly prefix: string;
  readonly suffix: string;
  readonly cache: PromptCache;
}

const EXPLICIT_PROMPT_CACHE_MODEL_PREFIXES = ["openai/gpt-5.6", "openai/gpt-6"];

const supportsExplicitPromptCache = (model: string) =>
  Array.some(EXPLICIT_PROMPT_CACHE_MODEL_PREFIXES, (prefix) => model.startsWith(prefix));

interface PromptRequestOptions {
  readonly model: string;
  readonly prompt: Prompt.RawInput | CacheablePrompt;
}

const PROMPT_CACHE_KEY_MAX_LENGTH = 64;

const providerCacheKey = (key: string) =>
  key.length <= PROMPT_CACHE_KEY_MAX_LENGTH
    ? key
    : `${key.slice(0, PROMPT_CACHE_KEY_MAX_LENGTH - 23)}~${createHash("sha256").update(key).digest("base64url").slice(0, 22)}`;

const promptRequest = ({ model, prompt }: PromptRequestOptions) => {
  if (!Predicate.hasProperty(prompt, "cache")) return { prompt, cache: undefined };
  if (!supportsExplicitPromptCache(model)) {
    return { prompt: `${prompt.prefix}${prompt.suffix}`, cache: undefined };
  }

  return {
    prompt: Prompt.make([
      {
        role: "user",
        content: [
          {
            type: "text",
            text: prompt.prefix,
            options: { openrouter: { promptCacheBreakpoint: { mode: "explicit" } } },
          },
          { type: "text", text: prompt.suffix },
        ],
      },
    ]),
    cache: { ...prompt.cache, key: providerCacheKey(prompt.cache.key) },
  };
};

interface GenerateObjectOptions<A, I extends Record<string, unknown>, R> {
  model: string;
  prompt: Prompt.RawInput | CacheablePrompt;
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

  const request = promptRequest({ model, prompt });
  const config = {
    ...(request.cache === undefined
      ? {}
      : {
          prompt_cache_key: request.cache.key,
          prompt_cache_options: { mode: "explicit" as const, ttl: request.cache.ttl },
        }),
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
    ...(request.cache === undefined ? {} : { prompt_cache_key: request.cache.key }),
    response_format: "json_schema",
    stream: false,
  };

  const response = yield* LanguageModel.generateObject({ prompt: request.prompt, schema }).pipe(
    Effect.provide(OpenRouterLanguageModel.model(model, config)),
    Effect.onExit((exit) =>
      captureGenerationExit({
        attempt,
        exit,
        model,
        modelParameters,
        observability,
        prompt: request.prompt,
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
