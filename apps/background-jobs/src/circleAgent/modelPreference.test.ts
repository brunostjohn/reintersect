import type { ModelDetails } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import { ModelProvider } from "@reintersect/database";
import { Option } from "effect";
import {
  CIRCLE_AGENT_MODEL_PREFERENCE,
  CIRCLE_AGENT_REASONING_EFFORT,
  circleAgentReasoningEffort,
  pickCircleAgentModel,
} from "./modelPreference";

const OPUS: ModelDetails = {
  provider: "AnthropicClaudeCode",
  id: "claude-opus-5-5",
  displayName: "Claude Opus 5.5",
  reasoningEfforts: ["low", "medium", "high", "xhigh", "max"],
};

const SONNET: ModelDetails = {
  provider: "AnthropicClaudeCode",
  id: "claude-sonnet-5",
  displayName: "Claude Sonnet 5",
  reasoningEfforts: ["low", "medium", "high"],
};

const HAIKU: ModelDetails = {
  provider: "AnthropicClaudeCode",
  id: "claude-haiku-5",
  displayName: "Claude Haiku 5",
  reasoningEfforts: ["low", "medium"],
};

const SOL: ModelDetails = {
  provider: "OpenAICodex",
  id: "gpt-6.1-sol",
  displayName: "GPT-6.1-Sol",
  reasoningEfforts: ["low", "medium", "high"],
};

const SOL_MINI: ModelDetails = {
  provider: "OpenAICodex",
  id: "gpt-6.1-sol-mini",
  displayName: "GPT-6.1-Sol-Mini",
};

const TERRA: ModelDetails = {
  provider: "OpenAICodex",
  id: "gpt-6.1-terra",
  displayName: "GPT-6.1-Terra",
  reasoningEfforts: ["high", "xhigh"],
  defaultReasoningEffort: "high",
};

const CLAUDE = ModelProvider.AnthropicClaudeCode;

const CODEX = ModelProvider.OpenAICodex;

const pick = (provider: ModelProvider, models: ReadonlyArray<ModelDetails>) =>
  Option.map(pickCircleAgentModel({ provider, models, configured: Option.none() }), ({ id }) => id);

const pickConfigured = (models: ReadonlyArray<ModelDetails>, configured: string) =>
  Option.map(
    pickCircleAgentModel({ provider: CLAUDE, models, configured: Option.some(configured) }),
    ({ id }) => id,
  );

describe("CIRCLE_AGENT_MODEL_PREFERENCE", () => {
  it("runs on Opus 5.5 and GPT-6.1 Sol at medium", () => {
    expect(CIRCLE_AGENT_MODEL_PREFERENCE).toStrictEqual({
      AnthropicClaudeCode: ["claude-opus-5-5"],
      OpenAICodex: ["gpt-6.1-sol"],
    });
    expect(CIRCLE_AGENT_REASONING_EFFORT).toBe("medium");
  });
});

describe("pickCircleAgentModel", () => {
  it("keeps the configured model when it is listed", () => {
    expect(pickConfigured([OPUS, SONNET], SONNET.id)).toStrictEqual(Option.some(SONNET.id));
  });

  it("moves to the preferred model when the configured one is gone", () => {
    expect(pickConfigured([SONNET, OPUS], "claude-retired-4")).toStrictEqual(Option.some(OPUS.id));
  });

  it("matches a dated snapshot of the preferred model", () => {
    expect(pick(CLAUDE, [SONNET, { ...OPUS, id: "claude-opus-5-5-20261001" }])).toStrictEqual(
      Option.some("claude-opus-5-5-20261001"),
    );
  });

  it("does not mistake a sibling model for the preferred one", () => {
    expect(pick(CODEX, [SOL_MINI, TERRA])).toStrictEqual(Option.some(TERRA.id));
  });

  it("falls back to the first listed model, skipping the cheap one", () => {
    expect(pick(CLAUDE, [HAIKU, SONNET])).toStrictEqual(Option.some(SONNET.id));
  });

  it("never runs on the cheap model even when it is all there is", () => {
    expect(pick(CLAUDE, [HAIKU])).toStrictEqual(Option.none());
  });

  it("prefers Sol on Codex", () => {
    expect(pick(CODEX, [TERRA, SOL])).toStrictEqual(Option.some(SOL.id));
  });
});

describe("circleAgentReasoningEffort", () => {
  it("keeps a stored effort the model supports", () => {
    expect(circleAgentReasoningEffort(OPUS, "high")).toBe("high");
  });

  it("runs at medium when nothing is stored or the stored effort is unsupported", () => {
    expect(circleAgentReasoningEffort(OPUS, null)).toBe("medium");
    expect(circleAgentReasoningEffort(SONNET, "xhigh")).toBe("medium");
  });

  it("uses the model's default when medium isn't offered", () => {
    expect(circleAgentReasoningEffort(TERRA, null)).toBe("high");
  });

  it("has no effort for a model without effort levels", () => {
    expect(circleAgentReasoningEffort(SOL_MINI, "high")).toBeUndefined();
  });
});
