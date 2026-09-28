import type { ModelDetails } from "@reintersect/effect/schema";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  LastAgentModelStore,
  lastAgentModelStorageKey,
  resolveAgentModelSelection,
} from "$lib/preferences/agentModel.svelte";

const USER_ID = "user_abc";
const OTHER_USER_ID = "user_xyz";

const CLAUDE: ModelDetails = {
  provider: "AnthropicClaudeCode",
  id: "claude-opus-5",
  displayName: "Claude Opus 5",
  reasoningEfforts: ["low", "medium", "high"],
};

const CODEX: ModelDetails = {
  provider: "OpenAICodex",
  id: "gpt-5.5",
  displayName: "GPT-5.5",
  reasoningEfforts: ["medium", "high", "xhigh"],
};

const EFFORTLESS: ModelDetails = {
  provider: "OpenAICodex",
  id: "gpt-5-mini",
  displayName: "GPT-5 mini",
};

const MODELS = [CLAUDE, CODEX, EFFORTLESS];

const replayWrites = () => {
  vi.mocked(localStorage.getItem).mockImplementation(
    (key) =>
      [...vi.mocked(localStorage.setItem).mock.calls]
        .reverse()
        .find(([storedKey]) => storedKey === key)?.[1] ?? null,
  );
};

beforeEach(() => {
  vi.clearAllMocks();
  replayWrites();
});

describe("resolveAgentModelSelection", () => {
  const fixture = { ...CLAUDE, id: "fixture:echo", displayName: "Fixture: Echo" };

  it.each([null, { modelId: fixture.id, provider: fixture.provider, reasoningEffort: "high" }])(
    "prefers a real model over fixtures regardless of ordering or remembered fixture: %j",
    (stored) => {
      expect(resolveAgentModelSelection([fixture, CODEX], stored)).toEqual({
        modelId: CODEX.id,
        provider: CODEX.provider,
        reasoningEffort: "medium",
      });
    },
  );

  it("allows a fixture default when no real model is available", () => {
    expect(resolveAgentModelSelection([fixture], null)?.modelId).toBe(fixture.id);
  });

  it("defaults to the newest available Sol instead of Astra, but preserves an explicit Astra pick", () => {
    const astra = { ...CODEX, id: "gpt-6-astra" };
    const sol = { ...CODEX, id: "gpt-6-sol" };
    const models = [astra, { ...CODEX, id: "gpt-5.6-sol" }, sol];

    expect(resolveAgentModelSelection(models, null)?.modelId).toBe(sol.id);
    expect(
      resolveAgentModelSelection(models, { modelId: astra.id, provider: astra.provider })?.modelId,
    ).toBe(astra.id);
  });

  it("defaults to the newest available Opus instead of another Claude family", () => {
    const opus = { ...CLAUDE, id: "claude-opus-5-5" };
    const models = [{ ...CLAUDE, id: "claude-fable-5" }, CLAUDE, opus];

    expect(resolveAgentModelSelection(models, null)?.modelId).toBe(opus.id);
  });

  it("falls back to the first available model when nothing is remembered", () => {
    expect(resolveAgentModelSelection(MODELS, null)).toEqual({
      modelId: CLAUDE.id,
      provider: CLAUDE.provider,
      reasoningEffort: "low",
    });
  });

  it("restores a remembered model and its remembered effort", () => {
    const stored = { modelId: CODEX.id, provider: CODEX.provider, reasoningEffort: "xhigh" };

    expect(resolveAgentModelSelection(MODELS, stored)).toEqual({
      modelId: CODEX.id,
      provider: CODEX.provider,
      reasoningEffort: "xhigh",
    });
  });

  it("drops a remembered effort the model no longer supports", () => {
    const stored = { modelId: CODEX.id, provider: CODEX.provider, reasoningEffort: "low" };

    expect(resolveAgentModelSelection(MODELS, stored)).toEqual({
      modelId: CODEX.id,
      provider: CODEX.provider,
      reasoningEffort: "medium",
    });
  });

  it("leaves the effort unset for a model that advertises none", () => {
    const stored = { modelId: EFFORTLESS.id, provider: EFFORTLESS.provider };

    expect(resolveAgentModelSelection(MODELS, stored)).toEqual({
      modelId: EFFORTLESS.id,
      provider: EFFORTLESS.provider,
      reasoningEffort: undefined,
    });
  });

  it("falls back when the remembered model is no longer available", () => {
    const stored = { modelId: "retired-slug", provider: "OpenAICodex", reasoningEffort: "high" };

    expect(resolveAgentModelSelection(MODELS, stored)).toEqual({
      modelId: CLAUDE.id,
      provider: CLAUDE.provider,
      reasoningEffort: "low",
    });
  });

  it("falls back when the remembered id matches but the provider does not", () => {
    const stored = { modelId: CODEX.id, provider: "AnthropicClaudeCode" };

    expect(resolveAgentModelSelection(MODELS, stored)).toEqual({
      modelId: CLAUDE.id,
      provider: CLAUDE.provider,
      reasoningEffort: "low",
    });
  });

  it.each([
    ["a bare string", "gpt-5.5"],
    ["an empty object", {}],
    ["a blank model id", { modelId: "", provider: "OpenAICodex" }],
    ["an unknown provider", { modelId: "gpt-5.5", provider: "GoogleGemini" }],
    [
      "an unknown effort",
      { modelId: "gpt-5.5", provider: "OpenAICodex", reasoningEffort: "turbo" },
    ],
  ])("falls back on malformed storage holding %s", (_label, stored) => {
    expect(resolveAgentModelSelection(MODELS, stored)).toEqual({
      modelId: CLAUDE.id,
      provider: CLAUDE.provider,
      reasoningEffort: "low",
    });
  });

  it("returns nothing when no model is available", () => {
    expect(resolveAgentModelSelection([], null)).toBeUndefined();
  });
});

describe("LastAgentModelStore", () => {
  it("round-trips a selection through the user-scoped key", () => {
    const store = new LastAgentModelStore(USER_ID);

    store.set({ modelId: CODEX.id, provider: CODEX.provider, reasoningEffort: "high" });

    expect(localStorage.setItem).toHaveBeenCalledWith(
      lastAgentModelStorageKey(USER_ID),
      JSON.stringify({ modelId: CODEX.id, provider: CODEX.provider, reasoningEffort: "high" }),
    );
    expect(store.resolve(MODELS)).toEqual({
      modelId: CODEX.id,
      provider: CODEX.provider,
      reasoningEffort: "high",
    });
  });

  it("keeps one user's selection out of another user's", () => {
    const store = new LastAgentModelStore(USER_ID);
    store.set({ modelId: CODEX.id, provider: CODEX.provider, reasoningEffort: "high" });

    expect(new LastAgentModelStore(OTHER_USER_ID).resolve(MODELS)).toEqual({
      modelId: CLAUDE.id,
      provider: CLAUDE.provider,
      reasoningEffort: "low",
    });
  });

  it("falls back when the stored value is not valid JSON", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(localStorage.getItem).mockReturnValue("not json");

    expect(new LastAgentModelStore(USER_ID).resolve(MODELS)).toEqual({
      modelId: CLAUDE.id,
      provider: CLAUDE.provider,
      reasoningEffort: "low",
    });
  });

  it("falls back when the remembered model disappeared from the list", () => {
    const store = new LastAgentModelStore(USER_ID);
    store.set({ modelId: CODEX.id, provider: CODEX.provider, reasoningEffort: "high" });

    expect(store.resolve([CLAUDE])).toEqual({
      modelId: CLAUDE.id,
      provider: CLAUDE.provider,
      reasoningEffort: "low",
    });
  });
});
