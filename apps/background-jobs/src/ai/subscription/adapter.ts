import type { ProviderOptions } from "@ai-sdk/provider-utils";
import type { KeyValueStore } from "@effect/platform";
import type { RedisClientService } from "@reintersect/effect/services/redis";
import type { SubscriptionAdapterOptions } from "./types";
import { ModelProvider } from "@reintersect/database";
import { claudeCodeProviderOptions, createClaudeCode, createCodex } from "@reintersect/effect/ai";
import { Effect, Match, Option } from "effect";

const OPENAI_PROVIDER_OPTIONS: ProviderOptions = { openai: { strictJsonSchema: false } };

export const subscriptionAdapter = Effect.fn("ai.subscriptionAdapter")(function* ({
  accountId,
  instructions,
  model,
  modelProvider,
  owner,
  reasoningEffort,
}: SubscriptionAdapterOptions) {
  const runtime = yield* Effect.runtime<RedisClientService | KeyValueStore.KeyValueStore>();

  const pinned = Option.match(accountId, {
    onNone: () => ({}),
    onSome: (pinnedAccountId) => ({ accountId: pinnedAccountId }),
  });
  const sharedSettings = {
    maxOutputTokens: model.maxOutputTokens,
    reasoning: reasoningEffort === "max" ? undefined : reasoningEffort,
  };

  return yield* Match.value(modelProvider).pipe(
    Match.when(Match.is(ModelProvider.OpenAICodex), () =>
      createCodex(owner, {
        instructions,
        reasoningEffort,
        reasoningSummary: "auto",
        model,
        ...pinned,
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
      createClaudeCode(owner, { runtime, ...pinned }).pipe(
        Effect.map((anthropic) => ({
          ...sharedSettings,
          instructions,
          model: anthropic(model.id),
          providerOptions: {
            anthropic: {
              structuredOutputMode: "outputFormat",
              ...claudeCodeProviderOptions(reasoningEffort).anthropic,
            },
          },
        })),
      ),
    ),
    Match.option,
    Effect.flatten,
  );
});
