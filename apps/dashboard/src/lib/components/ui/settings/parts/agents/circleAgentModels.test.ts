import type { ModelDetails } from "@reintersect/effect/schema";
import { describe, expect, it } from "vitest";
import {
  choiceFor,
  choiceModel,
  effectiveEffort,
  providerModels,
  resolveWorkspaceDefault,
  selectableModels,
} from "$lib/components/ui/settings/parts/agents/circleAgentModels";

const OPUS: ModelDetails = {
  provider: "AnthropicClaudeCode",
  id: "claude-opus-5-5",
  displayName: "Claude Opus 5.5",
  reasoningEfforts: ["low", "medium", "high", "xhigh", "max"],
};
const SOL: ModelDetails = {
  provider: "OpenAICodex",
  id: "gpt-5.6-sol",
  displayName: "GPT-5.6-Sol",
  reasoningEfforts: ["medium", "high"],
  defaultReasoningEffort: "high",
};
const FIXTURE: ModelDetails = {
  provider: "AnthropicClaudeCode",
  id: "fixture:echo",
  displayName: "Fixture: Echo",
  reasoningEfforts: ["low"],
};
const PLAIN: ModelDetails = { provider: "OpenAICodex", id: "gpt-4.1", displayName: "GPT-4.1" };
const TERRA: ModelDetails = {
  provider: "OpenAICodex",
  id: "gpt-5.6-terra",
  displayName: "GPT-5.6-Terra",
  reasoningEfforts: ["high", "xhigh"],
  defaultReasoningEffort: "high",
};

const MODELS = [OPUS, SOL, FIXTURE, PLAIN];

describe("selectableModels", () => {
  it("leaves fixture models out, since the circle agent never runs on them", () => {
    expect(selectableModels(MODELS)).toEqual([OPUS, SOL, PLAIN]);
  });

  it("narrows to one provider for a workspace row", () => {
    expect(providerModels(MODELS, "AnthropicClaudeCode")).toEqual([OPUS]);
    expect(providerModels(MODELS, "OpenAICodex")).toEqual([SOL, PLAIN]);
  });
});

describe("effectiveEffort", () => {
  it("keeps a stored effort the model supports", () => {
    expect(effectiveEffort(OPUS, "high")).toBe("high");
  });

  it("falls back to medium when the stored effort is missing or unsupported", () => {
    expect(effectiveEffort(OPUS, null)).toBe("medium");
    expect(effectiveEffort(OPUS, undefined)).toBe("medium");
    expect(effectiveEffort(SOL, "low")).toBe("medium");
  });

  it("uses the model default when medium is not offered", () => {
    expect(effectiveEffort(TERRA, "low")).toBe("high");
  });

  it("has no effort for a model without effort levels", () => {
    expect(effectiveEffort(PLAIN, "high")).toBeNull();
  });
});

describe("choiceFor", () => {
  it("carries the current effort across models that support it", () => {
    expect(choiceFor(SOL, "medium")).toEqual({
      provider: "OpenAICodex",
      modelId: "gpt-5.6-sol",
      reasoningEffort: "medium",
    });
  });

  it("never saves an effort the model would reject", () => {
    expect(choiceFor(PLAIN, "high").reasoningEffort).toBeNull();
    expect(choiceFor(SOL, "max").reasoningEffort).toBe("medium");
  });
});

describe("choiceModel", () => {
  it("matches the provider and the exact model id", () => {
    expect(
      choiceModel(MODELS, {
        provider: "AnthropicClaudeCode",
        modelId: "claude-opus-5-5",
        reasoningEffort: null,
      }),
    ).toBe(OPUS);
    expect(
      choiceModel(MODELS, {
        provider: "OpenAICodex",
        modelId: "claude-opus-5-5",
        reasoningEffort: null,
      }),
    ).toBeUndefined();
  });
});

describe("resolveWorkspaceDefault", () => {
  const workspaceModels = [
    { provider: "AnthropicClaudeCode" as const, modelId: "claude-opus-5-5", reasoningEffort: null },
    {
      provider: "OpenAICodex" as const,
      modelId: "gpt-5.6-sol",
      reasoningEffort: "medium" as const,
    },
  ];

  it("tries Claude first when the workspace has no provider preference", () => {
    expect(
      resolveWorkspaceDefault({ models: MODELS, workspaceModels, preferredProvider: null }),
    ).toEqual({ model: OPUS, reasoningEffort: "medium" });
  });

  it("follows the provider the workspace prefers", () => {
    expect(
      resolveWorkspaceDefault({
        models: MODELS,
        workspaceModels,
        preferredProvider: "OpenAICodex",
      }),
    ).toEqual({ model: SOL, reasoningEffort: "medium" });
  });

  it("moves to the other provider when the member lacks the preferred default", () => {
    expect(
      resolveWorkspaceDefault({ models: [SOL], workspaceModels, preferredProvider: null }),
    ).toEqual({ model: SOL, reasoningEffort: "medium" });
  });

  it("is unknown when no workspace default is usable", () => {
    expect(
      resolveWorkspaceDefault({ models: [PLAIN], workspaceModels, preferredProvider: null }),
    ).toBeUndefined();
    expect(
      resolveWorkspaceDefault({ models: MODELS, workspaceModels: [], preferredProvider: null }),
    ).toBeUndefined();
  });

  it("ignores a workspace default that points at a fixture model", () => {
    expect(
      resolveWorkspaceDefault({
        models: MODELS,
        workspaceModels: [
          { provider: "AnthropicClaudeCode", modelId: "fixture:echo", reasoningEffort: null },
        ],
        preferredProvider: null,
      }),
    ).toBeUndefined();
  });
});
