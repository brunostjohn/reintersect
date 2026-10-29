import type { OpenRouterCatalog } from "#evals/documents/catalog";
import { describe, expect, it } from "@effect/vitest";
import { Array, Option } from "effect";
import {
  checkStoryEvalModels,
  renderModelChecks,
  STORY_JUDGE_MODEL,
  STORY_OPENROUTER_BAKE_OFF_MODELS,
  STORY_SUBSCRIPTION_BAKE_OFF,
  STORY_SUBSCRIPTION_MODELS,
} from "#evals/stories/models";

const model = (id: string) => ({
  id,
  context_length: 400_000,
  pricing: { prompt: 0.000_003, completion: 0.000_015 },
  supported_parameters: ["structured_outputs", "reasoning"],
});

const catalogOf = (ids: ReadonlyArray<string>): OpenRouterCatalog => ({
  data: Array.map(ids, model),
  undecodedModels: 0,
});

describe("stories models", () => {
  it("checks the bake-off candidates and the judge", () => {
    const checks = checkStoryEvalModels(
      catalogOf([...STORY_OPENROUTER_BAKE_OFF_MODELS, STORY_JUDGE_MODEL]),
    );

    expect(Array.map(checks, ({ id }) => id)).toEqual([
      "anthropic/claude-opus-5.5",
      "openai/gpt-6.1-sol",
      "anthropic/claude-sonnet-5.5",
      "openai/gpt-5.6-sol",
    ]);
    expect(Array.every(checks, ({ found, structuredOutputs }) => found && structuredOutputs)).toBe(
      true,
    );
    expect(Option.map(checks[0].promptUsdPerMillion, (usd) => usd.toFixed(2))).toEqual(
      Option.some("3.00"),
    );
  });

  it("reports a missing id instead of passing", () => {
    const checks = checkStoryEvalModels(catalogOf(["openai/gpt-6.1-sol"]));
    const missing = Array.filter(checks, ({ found }) => !found);

    expect(Array.map(missing, ({ id }) => id)).toEqual([
      "anthropic/claude-opus-5.5",
      "anthropic/claude-sonnet-5.5",
      "openai/gpt-5.6-sol",
    ]);
    expect(renderModelChecks(checks)).toContain("MISSING  anthropic/claude-opus-5.5");
  });

  it("maps every role to subscription models and never judges with Sonnet", () => {
    expect(STORY_SUBSCRIPTION_MODELS.OpenAICodex.judge[0]).toBe("gpt-5.6-sol");
    expect(STORY_SUBSCRIPTION_MODELS.OpenAICodex.frontier[0]).toBe("gpt-6.1-sol");
    expect(
      Array.some(STORY_SUBSCRIPTION_MODELS.AnthropicClaudeCode.judge, (id) =>
        id.includes("sonnet"),
      ),
    ).toBe(false);
    expect(Array.map(STORY_SUBSCRIPTION_BAKE_OFF, (candidate) => candidate.model)).toEqual([
      "claude-opus-5-5",
      "claude-sonnet-5-5",
      "gpt-6.1-sol",
    ]);
  });
});
