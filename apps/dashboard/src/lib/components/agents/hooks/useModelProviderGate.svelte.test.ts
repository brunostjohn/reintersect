import type { ConversationType } from "@reintersect/database/browser";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  connectedProviders,
  resetConnectedProviders,
} from "$lib/components/ui/settings/parts/agents/connectedProviders.test-state.svelte";

vi.mock("@reintersect/zero", () => ({
  queries: { ai: { modelProviders: vi.fn() } },
}));

vi.mock("$lib/components/zero", () => ({ useZeroQuery: () => connectedProviders }));

const { useModelProviderGate } = await import(
  "$lib/components/agents/hooks/useModelProviderGate.svelte"
);

const CONNECTED = {
  id: "auth_claude_1",
  provider: "AnthropicClaudeCode",
  accountEmail: "bruno@reintersect.com",
  createdAt: Date.now(),
  refreshFailedAt: null,
};

type Provider = "AnthropicClaudeCode" | "OpenAICodex";

const readGate = <T>(
  read: (gate: ReturnType<typeof useModelProviderGate>) => T,
  inputs?: { requiredProvider?: Provider | null; lockedAgent?: ConversationType },
) => read(useModelProviderGate(inputs === undefined ? undefined : () => inputs));

beforeEach(() => resetConnectedProviders());

describe("useModelProviderGate", () => {
  it("fails open while the query is still loading", () => {
    resetConnectedProviders({ loading: true });

    expect(readGate((gate) => gate.blockedBy)).toBeUndefined();
    expect(readGate((gate) => gate.loading)).toBe(true);
  });

  it("waits for complete provider data even when cached credentials are present", () => {
    resetConnectedProviders({ current: [CONNECTED], complete: false, incompleteWithData: true });

    expect(readGate((gate) => gate.loading)).toBe(true);
  });

  it("fails open when the query errored, so an unknown never blocks the composer", () => {
    resetConnectedProviders({ error: new Error("offline") });

    expect(readGate((gate) => gate.blockedBy)).toBeUndefined();
  });

  it("blocks with 'none' once the query confirms there are no providers", () => {
    resetConnectedProviders({ notFound: true });

    expect(readGate((gate) => gate.blockedBy)).toBe("none");
  });

  it("does not block while at least one provider is healthy", () => {
    resetConnectedProviders({
      current: [
        CONNECTED,
        { ...CONNECTED, id: "auth_codex_1", provider: "OpenAICodex", refreshFailedAt: Date.now() },
      ],
    });

    expect(readGate((gate) => gate.blockedBy)).toBeUndefined();
  });

  it("blocks with 'stale' only when every provider needs reconnecting", () => {
    resetConnectedProviders({ current: [{ ...CONNECTED, refreshFailedAt: Date.now() }] });

    expect(readGate((gate) => gate.blockedBy)).toBe("stale");
    expect(readGate((gate) => gate.staleProviders)).toEqual(["AnthropicClaudeCode"]);
  });

  it("blocks with 'missingForModel' when the conversation's provider is not connected", () => {
    resetConnectedProviders({ current: [CONNECTED] });

    expect(readGate((gate) => gate.blockedBy, { requiredProvider: "OpenAICodex" })).toBe(
      "missingForModel",
    );
  });

  it("does not block when the conversation's provider is usable", () => {
    resetConnectedProviders({ current: [CONNECTED] });

    expect(
      readGate((gate) => gate.blockedBy, { requiredProvider: "AnthropicClaudeCode" }),
    ).toBeUndefined();
  });

  it("still reports 'none' for a model gap when nothing is connected at all", () => {
    resetConnectedProviders({ notFound: true });

    expect(readGate((gate) => gate.blockedBy, { requiredProvider: "OpenAICodex" })).toBe("none");
  });

  it("still reports 'stale' for a model gap when every provider needs reconnecting", () => {
    resetConnectedProviders({ current: [{ ...CONNECTED, refreshFailedAt: Date.now() }] });

    expect(readGate((gate) => gate.blockedBy, { requiredProvider: "OpenAICodex" })).toBe("stale");
  });

  it("treats a stale required provider as missing while another provider is usable", () => {
    resetConnectedProviders({
      current: [
        CONNECTED,
        { ...CONNECTED, id: "auth_codex_1", provider: "OpenAICodex", refreshFailedAt: Date.now() },
      ],
    });

    expect(readGate((gate) => gate.blockedBy, { requiredProvider: "OpenAICodex" })).toBe(
      "missingForModel",
    );
  });

  it("blocks with 'missingForAgent' when the locked agent's provider is not connected", () => {
    resetConnectedProviders({ current: [CONNECTED] });

    expect(
      readGate((gate) => gate.blockedBy, {
        requiredProvider: "OpenAICodex",
        lockedAgent: "codex",
      }),
    ).toBe("missingForAgent");
  });

  it("reports 'missingForAgent' ahead of 'none' when nothing is connected", () => {
    resetConnectedProviders({ notFound: true });

    expect(readGate((gate) => gate.blockedBy, { lockedAgent: "claudeCode" })).toBe(
      "missingForAgent",
    );
  });

  it("scopes 'stale' to the locked provider even while another provider is usable", () => {
    resetConnectedProviders({
      current: [
        { ...CONNECTED, provider: "OpenAICodex" },
        { ...CONNECTED, refreshFailedAt: Date.now() },
      ],
    });

    const inputs = { lockedAgent: "claudeCode" } as const;

    expect(readGate((gate) => gate.blockedBy, inputs)).toBe("stale");
    expect(readGate((gate) => gate.staleProviders, inputs)).toEqual(["AnthropicClaudeCode"]);
  });

  it("ignores other stale providers and the model's provider once the locked one is usable", () => {
    resetConnectedProviders({
      current: [CONNECTED, { ...CONNECTED, provider: "OpenAICodex", refreshFailedAt: Date.now() }],
    });

    const inputs = {
      requiredProvider: "OpenAICodex",
      lockedAgent: "claudeCode",
    } as const;

    expect(readGate((gate) => gate.blockedBy, inputs)).toBeUndefined();
    expect(readGate((gate) => gate.staleProviders, inputs)).toEqual([]);
  });

  it("gates a Reintersect conversation by its model's provider, not by the agent", () => {
    resetConnectedProviders({ current: [CONNECTED] });

    expect(
      readGate((gate) => gate.blockedBy, {
        requiredProvider: "OpenAICodex",
        lockedAgent: "reintersect",
      }),
    ).toBe("missingForModel");
  });

  it("still fails open for a locked agent while the query is loading", () => {
    resetConnectedProviders({ loading: true });

    expect(readGate((gate) => gate.blockedBy, { lockedAgent: "claudeCode" })).toBeUndefined();
  });

  it("reports only the stale providers, not every connected one", () => {
    resetConnectedProviders({
      current: [
        CONNECTED,
        { ...CONNECTED, id: "auth_codex_1", provider: "OpenAICodex", refreshFailedAt: Date.now() },
      ],
    });

    expect(readGate((gate) => gate.connectedProviders)).toEqual([
      "AnthropicClaudeCode",
      "OpenAICodex",
    ]);
    expect(readGate((gate) => gate.staleProviders)).toEqual(["OpenAICodex"]);
  });

  it("keeps a provider usable while one of its accounts is still healthy", () => {
    resetConnectedProviders({
      current: [
        { ...CONNECTED, id: "auth_claude_stale", refreshFailedAt: Date.now() },
        { ...CONNECTED, id: "auth_claude_healthy" },
      ],
    });

    expect(readGate((gate) => gate.blockedBy)).toBeUndefined();
    expect(readGate((gate) => gate.connectedProviders)).toEqual(["AnthropicClaudeCode"]);
    expect(readGate((gate) => gate.staleProviders)).toEqual([]);
    expect(
      readGate((gate) => gate.blockedBy, { requiredProvider: "AnthropicClaudeCode" }),
    ).toBeUndefined();
  });

  it("keeps a locked agent usable while one of its provider's accounts is healthy", () => {
    resetConnectedProviders({
      current: [
        { ...CONNECTED, id: "auth_claude_stale", refreshFailedAt: Date.now() },
        { ...CONNECTED, id: "auth_claude_healthy" },
        { ...CONNECTED, id: "auth_codex_1", provider: "OpenAICodex", refreshFailedAt: Date.now() },
      ],
    });

    const inputs = { lockedAgent: "claudeCode" } as const;

    expect(readGate((gate) => gate.blockedBy, inputs)).toBeUndefined();
    expect(readGate((gate) => gate.staleProviders, inputs)).toEqual([]);
    expect(readGate((gate) => gate.staleProviders)).toEqual(["OpenAICodex"]);
  });

  it("marks a provider stale once every one of its accounts needs reconnecting", () => {
    resetConnectedProviders({
      current: [
        { ...CONNECTED, id: "auth_claude_1", refreshFailedAt: Date.now() },
        { ...CONNECTED, id: "auth_claude_2", refreshFailedAt: Date.now() },
      ],
    });

    expect(readGate((gate) => gate.blockedBy)).toBe("stale");
    expect(readGate((gate) => gate.connectedProviders)).toEqual(["AnthropicClaudeCode"]);
    expect(readGate((gate) => gate.staleProviders)).toEqual(["AnthropicClaudeCode"]);
  });
});
