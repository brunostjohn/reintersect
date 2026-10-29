import type { LanguageModelV4 } from "@ai-sdk/provider";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { Config, Effect, Layer, Option, Redacted, Schema } from "effect";

export const OPENROUTER_API_URL = "https://openrouter.ai/api/v1";

const OPENROUTER_TEST_API_KEY = "test-openrouter-key";

export type OpenRouterReasoningEffort = "low" | "medium" | "high";

export interface OpenRouterModelOptions {
  readonly model: string;
  readonly reasoning?: OpenRouterReasoningEffort;
  readonly providerOrder?: ReadonlyArray<string>;
  readonly allowFallbacks?: boolean;
}

interface OpenRouterConnection {
  readonly apiKey: string;
  readonly baseURL: string;
  readonly fetch?: typeof globalThis.fetch;
}

const providerRouting = ({ providerOrder, allowFallbacks }: OpenRouterModelOptions) =>
  providerOrder === undefined && allowFallbacks === undefined
    ? {}
    : { provider: { order: providerOrder && [...providerOrder], allow_fallbacks: allowFallbacks } };

interface OpenRouterLanguageModels {
  readonly languageModel: (options: OpenRouterModelOptions) => LanguageModelV4;
}

const openRouterLanguageModels = (connection: OpenRouterConnection): OpenRouterLanguageModels => {
  const provider = createOpenRouter({ ...connection, compatibility: "strict" });

  return {
    languageModel: (options: OpenRouterModelOptions) =>
      provider.chat(options.model, {
        usage: { include: true },
        ...(options.reasoning === undefined ? {} : { reasoning: { effort: options.reasoning } }),
        ...providerRouting(options),
      }),
  };
};

export class OpenRouterModels extends Effect.Service<OpenRouterModels>()(
  "@reintersect/effect/ai/OpenRouterModels",
  {
    effect: Effect.gen(function* () {
      const { apiKey, baseURL } = yield* Config.all({
        apiKey: Config.redacted("AI_KEY"),
        baseURL: Config.string("AI_BASE_URL").pipe(Config.withDefault(OPENROUTER_API_URL)),
      });

      return openRouterLanguageModels({ apiKey: Redacted.value(apiKey), baseURL });
    }),
    accessors: true,
  },
) {}

export const OpenRouterModelsTest = (fetch: typeof globalThis.fetch) =>
  Layer.succeed(
    OpenRouterModels,
    OpenRouterModels.make(
      openRouterLanguageModels({
        apiKey: OPENROUTER_TEST_API_KEY,
        baseURL: OPENROUTER_API_URL,
        fetch,
      }),
    ),
  );

export const openRouterCostUsd = (providerMetadata: unknown) =>
  Schema.decodeUnknownOption(
    Schema.Struct({
      openrouter: Schema.Struct({
        usage: Schema.Struct({ cost: Schema.NonNegative.pipe(Schema.finite()) }),
      }),
    }),
  )(providerMetadata).pipe(Option.map(({ openrouter }) => openrouter.usage.cost));
