import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import { FIXTURE_MODEL_DETAILS, isListedFixtureModel } from "./fixtureModels";

describe("isListedFixtureModel", () => {
  it("is true for every listed fixture model, whatever its provider", () => {
    expect(isListedFixtureModel("fixture:echo")).toBe(true);
    expect(isListedFixtureModel("fixture:codex")).toBe(true);
  });

  it("is false for real models and for fixture ids nobody listed", () => {
    expect(isListedFixtureModel("claude-opus-5-5")).toBe(false);
    expect(isListedFixtureModel("gpt-5.6-sol")).toBe(false);
    expect(isListedFixtureModel("fixture:not-a-model")).toBe(false);
  });

  it("offers a fixture model for each harness provider", () => {
    const providers = Array.dedupe(Array.map(FIXTURE_MODEL_DETAILS, ({ provider }) => provider));

    expect(providers).toEqual(expect.arrayContaining(["AnthropicClaudeCode", "OpenAICodex"]));
  });
});
