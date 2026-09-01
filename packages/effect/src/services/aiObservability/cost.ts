import type { AiModelProvider, AiProvider, CostPolicy } from "#services/aiObservability/types";
import { ANTHROPIC_BASE_URL } from "#ai/adapters/claudeCode/constants";

export const OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1";
export const CODEX_BASE_URL = "https://chatgpt.com/backend-api/codex";

export interface ProviderRoute {
  readonly provider: AiProvider;
  readonly baseUrl: string;
  readonly costPolicy: CostPolicy;
}

const PROVIDER_ROUTES: Record<AiModelProvider, ProviderRoute> = {
  AnthropicClaudeCode: {
    provider: "anthropic",
    baseUrl: ANTHROPIC_BASE_URL,
    costPolicy: "subscription",
  },
  OpenAICodex: { provider: "openai", baseUrl: CODEX_BASE_URL, costPolicy: "subscription" },
  OpenRouter: { provider: "openrouter", baseUrl: OPENROUTER_BASE_URL, costPolicy: "provider" },
};

export const providerRoute = (modelProvider: AiModelProvider): ProviderRoute =>
  PROVIDER_ROUTES[modelProvider];

export const SUBSCRIPTION_COST_PROPERTIES = {
  $ai_input_token_price: 0,
  $ai_output_token_price: 0,
  $ai_cache_read_token_price: 0,
  $ai_cache_write_token_price: 0,
  $ai_billable: false,
  billing: "subscription",
} as const;

interface CostPropertiesOptions {
  readonly costPolicy: CostPolicy;
  readonly totalCostUsd?: number | undefined;
}

export const costProperties = ({ costPolicy, totalCostUsd }: CostPropertiesOptions) =>
  costPolicy === "subscription"
    ? SUBSCRIPTION_COST_PROPERTIES
    : {
        billing: "provider",
        ...(totalCostUsd === undefined ? {} : { $ai_total_cost_usd: totalCostUsd }),
      };
