import { ModelProvider } from "@reintersect/database";
import { Array, Match, Option, pipe, String } from "effect";

const CLAUDE_FAMILY = /^claude-([a-z]+)-/;

export const modelFamily = (provider: ModelProvider, modelId: string) =>
  Match.value(provider).pipe(
    Match.when(ModelProvider.AnthropicClaudeCode, () =>
      pipe(
        Option.fromNullable(CLAUDE_FAMILY.exec(modelId.toLowerCase())),
        Option.flatMap((match) => Array.get(match, 1)),
      ),
    ),
    Match.when(ModelProvider.OpenAICodex, () => Option.none<string>()),
    Match.exhaustive,
  );

export const familyLabel = (family: string) => String.capitalize(family.toLowerCase());
