import type { ModelProvider } from "./types";
import { Match } from "effect";
import { ClaudeIcon, OpenAIIcon } from "$lib/components/agents/icons";

export const modelProviderIcon = Match.type<ModelProvider>().pipe(
  Match.when("AnthropicClaudeCode", () => ClaudeIcon),
  Match.when("OpenAICodex", () => OpenAIIcon),
  Match.exhaustive,
);
