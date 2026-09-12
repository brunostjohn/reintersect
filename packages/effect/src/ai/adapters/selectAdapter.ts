import type { ModelProvider } from "@reintersect/database";
import { Match } from "effect";
import { createClaudeCode } from "#ai/adapters/claudeCode/index";
import { createCodex } from "#ai/adapters/codex/index";

export const getAdapter = <MP extends ModelProvider>(provider: ModelProvider) =>
  Match.value(provider).pipe(
    Match.when(Match.is("OpenAICodex"), () => createCodex),
    Match.when(Match.is("AnthropicClaudeCode"), () => createClaudeCode),
    Match.option,
  );
