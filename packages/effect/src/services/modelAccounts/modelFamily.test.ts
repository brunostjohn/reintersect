import { ModelProvider } from "@reintersect/database";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { familyLabel, modelFamily } from "./modelFamily.ts";

describe("modelFamily", () => {
  it("reads the family from a Claude model id", () => {
    expect(modelFamily(ModelProvider.AnthropicClaudeCode, "claude-fable-5-1")).toStrictEqual(
      Option.some("fable"),
    );
    expect(
      modelFamily(ModelProvider.AnthropicClaudeCode, "claude-haiku-4-5-20251001"),
    ).toStrictEqual(Option.some("haiku"));
    expect(modelFamily(ModelProvider.AnthropicClaudeCode, "Claude-Opus-5-5")).toStrictEqual(
      Option.some("opus"),
    );
  });

  it("has no family for ids it cannot read or for Codex", () => {
    expect(modelFamily(ModelProvider.AnthropicClaudeCode, "fixture:model")).toStrictEqual(
      Option.none(),
    );
    expect(modelFamily(ModelProvider.OpenAICodex, "gpt-5.6-sol")).toStrictEqual(Option.none());
  });

  it("labels a family for display", () => {
    expect(familyLabel("fable")).toBe("Fable");
    expect(familyLabel("SONNET")).toBe("Sonnet");
  });
});
