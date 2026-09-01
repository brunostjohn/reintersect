import type { Response } from "@effect/ai";
import type { LanguageModelUsage } from "ai";
import type { TokenUsage } from "#services/aiObservability/types";

export const usageFromEffectAi = (usage: Response.Usage): TokenUsage => ({
  inputTokens: usage.inputTokens,
  outputTokens: usage.outputTokens,
  reasoningTokens: usage.reasoningTokens,
  cacheReadInputTokens: usage.cachedInputTokens,
  cacheReportingExclusive: false,
});

export const usageFromAiSdk = (usage: LanguageModelUsage): TokenUsage => {
  const { noCacheTokens } = usage.inputTokenDetails;
  const shared = {
    outputTokens: usage.outputTokens,
    reasoningTokens: usage.outputTokenDetails.reasoningTokens,
    cacheReadInputTokens: usage.inputTokenDetails.cacheReadTokens,
    cacheCreationInputTokens: usage.inputTokenDetails.cacheWriteTokens,
  };

  return noCacheTokens === undefined
    ? { ...shared, inputTokens: usage.inputTokens, cacheReportingExclusive: false }
    : { ...shared, inputTokens: noCacheTokens, cacheReportingExclusive: true };
};

const optional = (key: string, value: number | boolean | undefined) =>
  value === undefined ? {} : { [key]: value };

export const usageProperties = (
  usage: TokenUsage | undefined,
): Record<string, number | boolean> => ({
  $ai_input_tokens: usage?.inputTokens ?? 0,
  $ai_output_tokens: usage?.outputTokens ?? 0,
  ...optional("$ai_reasoning_tokens", usage?.reasoningTokens),
  ...optional("$ai_cache_read_input_tokens", usage?.cacheReadInputTokens),
  ...optional("$ai_cache_creation_input_tokens", usage?.cacheCreationInputTokens),
  ...optional("$ai_cache_reporting_exclusive", usage?.cacheReportingExclusive),
});
