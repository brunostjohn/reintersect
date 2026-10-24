import type { ModelProvider } from "@reintersect/database";
import { getModelCapabilities } from "@ai-sdk/anthropic/internal";

export interface HonoursRequiredToolChoiceOptions {
  readonly modelProvider: ModelProvider;
  readonly modelId: string;
}

export const honoursRequiredToolChoice = ({
  modelProvider,
  modelId,
}: HonoursRequiredToolChoiceOptions) =>
  modelProvider !== "AnthropicClaudeCode" || !getModelCapabilities(modelId).rejectsForcedToolUse;
