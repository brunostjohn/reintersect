import type { ProviderOptions } from "@ai-sdk/provider-utils";
import type { KeyValueStore } from "@effect/platform";
import type { RedisClientService } from "@reintersect/effect/services";
import type { SubscriptionAdapterOptions } from "./types";
import { ModelProvider } from "@reintersect/database";
import { createClaudeCode, createCodex } from "@reintersect/effect/ai";
import { Effect, Match } from "effect";

const ANTHROPIC_STRUCTURED_OUTPUT_BETA = "structured-outputs-2025-11-13";

const ANTHROPIC_PROVIDER_OPTIONS: ProviderOptions = {
  anthropic: {
    structuredOutputMode: "outputFormat",
    anthropicBeta: [ANTHROPIC_STRUCTURED_OUTPUT_BETA],
  },
};

const OPENAI_PROVIDER_OPTIONS: ProviderOptions = { openai: { strictJsonSchema: false } };

export const subscriptionAdapter = Effect.fn("ai.subscriptionAdapter")(function* ({
  instructions,
  model,
  modelProvider,
  reasoningEffort,
  timeout,
  userId,
}: SubscriptionAdapterOptions) {
  const runtime = yield* Effect.runtime<RedisClientService | KeyValueStore.KeyValueStore>();

  const sharedSettings = {
    maxOutputTokens: model.maxOutputTokens,
    reasoning: reasoningEffort === "max" ? undefined : reasoningEffort,
  };

  return yield* Match.value(modelProvider).pipe(
    Match.when(Match.is(ModelProvider.OpenAICodex), () =>
      createCodex(userId, {
        instructions,
        reasoningEffort,
        reasoningSummary: "auto",
        model,
      }).pipe(
        Effect.map((codex) => ({
          ...sharedSettings,
          instructions: undefined,
          model: codex(model.id),
          providerOptions: OPENAI_PROVIDER_OPTIONS,
        })),
      ),
    ),
    Match.when(Match.is(ModelProvider.AnthropicClaudeCode), () =>
      createClaudeCode(userId, { runtime, timeouts: { messages: timeout } }).pipe(
        Effect.map((anthropic) => ({
          ...sharedSettings,
          instructions,
          model: anthropic(model.id),
          providerOptions: ANTHROPIC_PROVIDER_OPTIONS,
        })),
      ),
    ),
    Match.option,
    Effect.flatten,
  );
});
