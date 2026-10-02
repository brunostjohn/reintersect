import { describe, expect, it } from "vitest";
import { agentAvailability, agentControl, agentKindName } from "./agentKind";

describe("agentKindName", () => {
  it("names each agent by its product name", () => {
    expect(agentKindName("reintersect")).toBe("Reintersect");
    expect(agentKindName("claudeCode")).toBe("Claude Code");
    expect(agentKindName("codex")).toBe("Codex");
  });
});

describe("agentAvailability", () => {
  it("keeps Reintersect ready and asks to connect harnesses without a provider", () => {
    expect(agentAvailability({ connected: [], stale: [] })).toEqual({
      reintersect: "ready",
      claudeCode: "connect",
      codex: "connect",
    });
  });

  it("marks a harness ready once its provider is connected and healthy", () => {
    expect(agentAvailability({ connected: ["AnthropicClaudeCode"], stale: [] })).toEqual({
      reintersect: "ready",
      claudeCode: "ready",
      codex: "connect",
    });
  });

  it("asks to reconnect a harness whose provider credentials were rejected", () => {
    expect(
      agentAvailability({
        connected: ["AnthropicClaudeCode", "OpenAICodex"],
        stale: ["OpenAICodex"],
      }),
    ).toEqual({ reintersect: "ready", claudeCode: "ready", codex: "reconnect" });
  });
});

describe("agentControl", () => {
  it.each([
    { flagEnabled: true, locked: false, conversationId: undefined, expected: "picker" },
    { flagEnabled: false, locked: false, conversationId: undefined, expected: "none" },
    { flagEnabled: true, locked: false, conversationId: "chat-1", expected: "none" },
    { flagEnabled: true, locked: true, conversationId: "chat-1", expected: "label" },
    { flagEnabled: false, locked: true, conversationId: "chat-1", expected: "none" },
  ] as const)(
    "shows $expected for a Reintersect conversation (flag $flagEnabled, locked $locked, id $conversationId)",
    ({ expected, ...options }) => {
      expect(agentControl({ ...options, conversationType: "reintersect" })).toBe(expected);
    },
  );

  it("labels a locked harness conversation even while the rollout flag is off", () => {
    expect(
      agentControl({
        flagEnabled: false,
        locked: true,
        conversationId: "chat-1",
        conversationType: "claudeCode",
      }),
    ).toBe("label");
  });
});
