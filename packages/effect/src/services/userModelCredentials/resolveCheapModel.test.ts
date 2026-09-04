import type { ModelDetails } from "#schema/index";
import { describe, expect, it } from "@effect/vitest";
import { ModelProvider } from "@reintersect/database";
import { Option } from "effect";
import { resolveCheapModel } from "#services/userModelCredentials/resolveCheapModel";

const model = (
  overrides: Partial<ModelDetails> & Pick<ModelDetails, "provider" | "id">,
): ModelDetails => ({ displayName: overrides.id, ...overrides });

describe("resolveCheapModel", () => {
  it("picks the newest haiku for Anthropic", () => {
    const cheap = resolveCheapModel(ModelProvider.AnthropicClaudeCode, [
      model({ provider: "AnthropicClaudeCode", id: "claude-opus-5" }),
      model({
        provider: "AnthropicClaudeCode",
        id: "claude-haiku-4",
        createdAt: "2024-11-01T00:00:00Z",
      }),
      model({
        provider: "AnthropicClaudeCode",
        id: "claude-haiku-4-5",
        createdAt: "2025-10-01T00:00:00Z",
      }),
    ]);

    expect(Option.map(cheap, (found) => found.id)).toStrictEqual(Option.some("claude-haiku-4-5"));
  });

  it("picks the first mini or nano in the provider's priority order for Codex", () => {
    const cheap = resolveCheapModel(ModelProvider.OpenAICodex, [
      model({ provider: "OpenAICodex", id: "gpt-5.6-sol" }),
      model({ provider: "OpenAICodex", id: "gpt-5-nano" }),
      model({ provider: "OpenAICodex", id: "gpt-5-mini" }),
    ]);

    expect(Option.map(cheap, (found) => found.id)).toStrictEqual(Option.some("gpt-5-nano"));
  });

  it("resolves to none when the list has no cheap sibling", () => {
    const anthropic = resolveCheapModel(ModelProvider.AnthropicClaudeCode, [
      model({ provider: "AnthropicClaudeCode", id: "claude-opus-5" }),
    ]);
    const codex = resolveCheapModel(ModelProvider.OpenAICodex, [
      model({ provider: "OpenAICodex", id: "gpt-5.6-sol" }),
    ]);

    expect(Option.isNone(anthropic)).toBe(true);
    expect(Option.isNone(codex)).toBe(true);
  });
});
