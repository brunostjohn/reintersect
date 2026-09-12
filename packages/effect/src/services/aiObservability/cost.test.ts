import { describe, expect, it } from "@effect/vitest";
import { CODEX_BASE_URL } from "#ai/adapters/codex/constants";
import { costProperties, providerRoute } from "#services/aiObservability/cost";
import { CODEX_API_ENDPOINT } from "#services/userModelCredentials/adapters/codex/constants";

describe("cost policy", () => {
  it("routes model providers to PostHog providers and cost policies", () => {
    expect(providerRoute("AnthropicClaudeCode")).toEqual({
      provider: "anthropic",
      baseUrl: "https://api.anthropic.com/v1",
      costPolicy: "subscription",
    });
    expect(providerRoute("OpenAICodex")).toMatchObject({
      provider: "openai",
      costPolicy: "subscription",
    });
    expect(providerRoute("OpenRouter")).toMatchObject({
      provider: "openrouter",
      costPolicy: "provider",
    });
    expect(CODEX_API_ENDPOINT.startsWith(CODEX_BASE_URL)).toBe(true);
  });

  it("forces zero prices for subscriptions and passes provider totals through", () => {
    expect(costProperties({ costPolicy: "subscription", totalCostUsd: 3 })).toEqual({
      $ai_input_token_price: 0,
      $ai_output_token_price: 0,
      $ai_cache_read_token_price: 0,
      $ai_cache_write_token_price: 0,
      $ai_billable: false,
      billing: "subscription",
    });
    expect(costProperties({ costPolicy: "provider", totalCostUsd: 0.5 })).toEqual({
      billing: "provider",
      $ai_total_cost_usd: 0.5,
    });
    expect(costProperties({ costPolicy: "provider" })).toEqual({ billing: "provider" });
  });
});
