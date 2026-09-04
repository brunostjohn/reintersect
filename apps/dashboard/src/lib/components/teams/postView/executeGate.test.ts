import { describe, expect, it } from "vitest";
import { getExecuteBlockedReason } from "./executeGate";

const agentNoun = {
  lower: "agent",
  lowerPlural: "agents",
  title: "Agent",
  titlePlural: "Agents",
  indefinite: "an agent",
};

describe("getExecuteBlockedReason", () => {
  it("explains how to connect a provider when none exists", () => {
    expect(getExecuteBlockedReason({ blockedBy: "none", staleProviders: [], agentNoun })).toBe(
      "Agents run on your own Claude or ChatGPT plan. Connect a provider in Settings › Agents to execute.",
    );
  });

  it("names the providers that need reconnecting", () => {
    expect(
      getExecuteBlockedReason({
        blockedBy: "stale",
        staleProviders: ["AnthropicClaudeCode", "OpenAICodex"],
        agentNoun,
      }),
    ).toBe(
      "Claude Code and OpenAI Codex rejected your saved credentials, so agents can't run until you sign in again.",
    );
  });

  it("does not block otherwise", () => {
    expect(
      getExecuteBlockedReason({ blockedBy: undefined, staleProviders: [], agentNoun }),
    ).toBeUndefined();
    expect(
      getExecuteBlockedReason({ blockedBy: "missingForModel", staleProviders: [], agentNoun }),
    ).toBeUndefined();
  });
});
