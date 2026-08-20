import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  connectedProviders,
  resetConnectedProviders,
} from "$lib/components/ui/settings/parts/agents/connectedProviders.test-state.svelte";

vi.mock("@reintersect/zero", () => ({
  queries: { ai: { modelProviders: vi.fn() } },
}));

vi.mock("$lib/components/zero", () => ({ useZeroQuery: () => connectedProviders }));

const { useModelProviderGate } = await import("$lib/components/agents/useModelProviderGate.svelte");

const CONNECTED = {
  provider: "AnthropicClaudeCode",
  accountEmail: "bruno@reintersect.com",
  createdAt: Date.now(),
  refreshFailedAt: null,
};

const readGate = <T>(read: (gate: ReturnType<typeof useModelProviderGate>) => T) =>
  read(useModelProviderGate());

beforeEach(() => resetConnectedProviders());

describe("useModelProviderGate", () => {
  it("fails open while the query is still loading", () => {
    resetConnectedProviders({ loading: true });

    expect(readGate((gate) => gate.blockedBy)).toBeUndefined();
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
      current: [CONNECTED, { ...CONNECTED, provider: "OpenAICodex", refreshFailedAt: Date.now() }],
    });

    expect(readGate((gate) => gate.blockedBy)).toBeUndefined();
  });

  it("blocks with 'stale' only when every provider needs reconnecting", () => {
    resetConnectedProviders({ current: [{ ...CONNECTED, refreshFailedAt: Date.now() }] });

    expect(readGate((gate) => gate.blockedBy)).toBe("stale");
    expect(readGate((gate) => gate.staleProviders)).toEqual(["AnthropicClaudeCode"]);
  });

  it("reports only the stale providers, not every connected one", () => {
    resetConnectedProviders({
      current: [CONNECTED, { ...CONNECTED, provider: "OpenAICodex", refreshFailedAt: Date.now() }],
    });

    expect(readGate((gate) => gate.connectedProviders)).toEqual([
      "AnthropicClaudeCode",
      "OpenAICodex",
    ]);
    expect(readGate((gate) => gate.staleProviders)).toEqual(["OpenAICodex"]);
  });
});
