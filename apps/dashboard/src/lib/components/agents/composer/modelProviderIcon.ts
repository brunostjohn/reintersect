import type { ModelProvider } from "./types";
import { ClaudeIcon, OpenAIIcon } from "@reintersect/ui";
import { Match } from "effect";

export const modelProviderIcon = Match.type<ModelProvider>().pipe(
  Match.when("AnthropicClaudeCode", () => ClaudeIcon),
  Match.when("OpenAICodex", () => OpenAIIcon),
  Match.exhaustive,
);
