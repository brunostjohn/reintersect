import type { ModelProviderToSpecificsKey } from "#types/modelAuth";
import { ModelProvider } from "@reintersect/database";
import { Match } from "effect";

export const modelProviderToInclude = Match.type<ModelProvider>().pipe(
  Match.when(Match.is(ModelProvider.OpenAICodex), () => ({
    select: {
      codexProviderSpecifics: true,
      anthropicClaudeCodeProviderSpecifics: false,
      provider: true,
      id: true,
    },
  })),
  Match.when(Match.is(ModelProvider.AnthropicClaudeCode), () => ({
    select: {
      anthropicClaudeCodeProviderSpecifics: true,
      codexProviderSpecifics: false,
      provider: true,
      id: true,
    },
  })),
  Match.exhaustive,
);

export const modelProviderToSpecificsKey = <MP extends ModelProvider>(provider: ModelProvider) =>
  Match.value(provider).pipe(
    Match.withReturnType<ModelProviderToSpecificsKey<typeof provider>>(),
    Match.when(
      Match.is(ModelProvider.OpenAICodex),
      () => "codexProviderSpecifics" as ModelProviderToSpecificsKey<typeof provider>,
    ),
    Match.when(
      Match.is(ModelProvider.AnthropicClaudeCode),
      () => "anthropicClaudeCodeProviderSpecifics" as ModelProviderToSpecificsKey<typeof provider>,
    ),
    Match.exhaustive,
  );
