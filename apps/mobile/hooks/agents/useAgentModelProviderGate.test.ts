/// <reference types="jest" />

import { displayGateStatus, resolveAgentModelProviderGate } from "./useAgentModelProviderGate";

jest.mock("@reintersect/database/zero/react", () => ({ useQuery: jest.fn() }));
jest.mock("@reintersect/zero", () => ({ queries: { ai: { modelProviders: jest.fn() } } }));
jest.mock("@reintersect/effect/schema", () => ({ lockedModelProvider: jest.fn() }));

it("blocks cached models when their provider is stale or missing, then allows a reconnected provider", () => {
  const stale = { provider: "OpenAICodex" as const, refreshFailedAt: new Date() };
  const connected = { provider: "AnthropicClaudeCode" as const, refreshFailedAt: null };

  expect(
    resolveAgentModelProviderGate({
      rows: [stale],
      status: "unknown",
      requiredProvider: stale.provider,
    }),
  ).toBe("loading");
  expect(
    resolveAgentModelProviderGate({
      rows: [stale],
      status: "complete",
      requiredProvider: stale.provider,
    }),
  ).toBe("stale");
  expect(
    resolveAgentModelProviderGate({
      rows: [stale, connected],
      status: "complete",
      requiredProvider: stale.provider,
    }),
  ).toBe("missingForModel");
  expect(
    resolveAgentModelProviderGate({
      rows: [stale, connected],
      status: "complete",
      requiredProvider: connected.provider,
    }),
  ).toBeNull();
  expect(
    resolveAgentModelProviderGate({
      rows: [{ ...stale, refreshFailedAt: null }],
      status: "complete",
      requiredProvider: stale.provider,
    }),
  ).toBeNull();
  expect(
    resolveAgentModelProviderGate({
      rows: undefined,
      status: "error",
      requiredProvider: stale.provider,
    }),
  ).toBe("error");
});

it("gates a harness conversation on its own provider", () => {
  const codex = { provider: "OpenAICodex" as const, refreshFailedAt: null };
  const staleCodex = { ...codex, refreshFailedAt: new Date() };
  const claude = { provider: "AnthropicClaudeCode" as const, refreshFailedAt: null };

  expect(
    resolveAgentModelProviderGate({ rows: [], status: "complete", lockedProvider: "OpenAICodex" }),
  ).toBe("missingForAgent");
  expect(
    resolveAgentModelProviderGate({
      rows: [claude],
      status: "complete",
      lockedProvider: "OpenAICodex",
    }),
  ).toBe("missingForAgent");
  expect(
    resolveAgentModelProviderGate({
      rows: [claude, staleCodex],
      status: "complete",
      lockedProvider: "OpenAICodex",
    }),
  ).toBe("stale");
  expect(
    resolveAgentModelProviderGate({
      rows: [staleCodex, codex],
      status: "complete",
      requiredProvider: "AnthropicClaudeCode",
      lockedProvider: "OpenAICodex",
    }),
  ).toBeNull();
});

it("settles the display gate from cached rows but never from an empty cache", () => {
  const connected = { provider: "AnthropicClaudeCode" as const, refreshFailedAt: null };

  expect(displayGateStatus([connected], "cached")).toBe("complete");
  expect(displayGateStatus([], "cached")).toBe("cached");
  expect(displayGateStatus(undefined, "cached")).toBe("cached");
  expect(displayGateStatus([connected], "unknown")).toBe("complete");
  expect(displayGateStatus([], "unknown")).toBe("unknown");
  expect(displayGateStatus(undefined, "unknown")).toBe("unknown");
  expect(displayGateStatus([connected], "error")).toBe("error");
});

it.each([{ rows: [] }, { rows: [{ provider: "OpenAICodex" as const, refreshFailedAt: null }] }])(
  "waits for confirmation of cached providers %j",
  ({ rows }) => {
    expect(resolveAgentModelProviderGate({ rows, status: "cached" })).toBe("loading");
  },
);
