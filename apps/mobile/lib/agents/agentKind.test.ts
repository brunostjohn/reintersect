/// <reference types="jest" />

import { agentAvailability, agentKindName, resolveAgentKind } from "./agentKind";

jest.mock("@reintersect/effect/schema", () => ({
  HARNESS_MODEL_PROVIDER: { claudeCode: "AnthropicClaudeCode", codex: "OpenAICodex" },
}));

describe("agent kinds", () => {
  it("marks harness kinds ready, connect or reconnect from the member's providers", () => {
    expect(
      agentAvailability({
        connected: ["AnthropicClaudeCode", "OpenAICodex"],
        stale: ["OpenAICodex"],
      }),
    ).toEqual({ reintersect: "ready", claudeCode: "ready", codex: "reconnect" });
    expect(agentAvailability({ connected: [], stale: [] })).toEqual({
      reintersect: "ready",
      claudeCode: "connect",
      codex: "connect",
    });
  });

  it("falls back to Reintersect when the remembered kind is not ready", () => {
    const availability = { reintersect: "ready", claudeCode: "ready", codex: "reconnect" } as const;

    expect(resolveAgentKind({ remembered: "claudeCode", availability })).toBe("claudeCode");
    expect(resolveAgentKind({ remembered: "codex", availability })).toBe("reintersect");
    expect(resolveAgentKind({ remembered: undefined, availability })).toBe("reintersect");
  });

  it("names each kind", () => {
    expect(
      ["reintersect", "claudeCode", "codex"].map((kind) => agentKindName(kind as never)),
    ).toEqual(["Reintersect", "Claude Code", "Codex"]);
  });
});
