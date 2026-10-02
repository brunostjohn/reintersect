import type { ModelDetails } from "@reintersect/effect/schema";
import type { AgentAvailabilityByKind } from "$lib/preferences/types";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  LastAgentKindStore,
  LastAgentModelStore,
  lastAgentKindStorageKey,
  lastAgentModelStorageKey,
  resolveAgentKind,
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

describe("lastAgentModelStorageKey", () => {
  it("keeps the original key for the Reintersect agent", () => {
    expect(lastAgentModelStorageKey(USER_ID)).toBe(
      `reintersect::preferences::agent-model::${USER_ID}`,
    );
    expect(lastAgentModelStorageKey(USER_ID, "reintersect")).toBe(
      `reintersect::preferences::agent-model::${USER_ID}`,
    );
  });

  it.each(["claudeCode", "codex"] as const)("suffixes the %s agent's key", (type) => {
    expect(lastAgentModelStorageKey(USER_ID, type)).toBe(
      `reintersect::preferences::agent-model::${USER_ID}::${type}`,
    );
  });

  it("remembers a model per agent", () => {
    new LastAgentModelStore(USER_ID).set({ modelId: CODEX.id, provider: CODEX.provider });
    new LastAgentModelStore(USER_ID, "claudeCode").set({
      modelId: CLAUDE.id,
      provider: CLAUDE.provider,
      reasoningEffort: "high",
    });

    expect(new LastAgentModelStore(USER_ID).remembered?.modelId).toBe(CODEX.id);
    expect(new LastAgentModelStore(USER_ID, "claudeCode").remembered?.modelId).toBe(CLAUDE.id);
    expect(new LastAgentModelStore(USER_ID, "codex").remembered).toBeUndefined();
  });
});

describe("resolveAgentKind", () => {
  const ALL_READY: AgentAvailabilityByKind = {
    reintersect: "ready",
    claudeCode: "ready",
    codex: "ready",
  };

  it("uses the remembered agent while it is ready", () => {
    expect(resolveAgentKind({ remembered: "codex", availability: ALL_READY })).toBe("codex");
  });

  it("starts with Reintersect when nothing is remembered", () => {
    expect(resolveAgentKind({ remembered: undefined, availability: ALL_READY })).toBe(
      "reintersect",
    );
  });

  it.each(["connect", "reconnect"] as const)(
    "falls back to Reintersect when the remembered agent needs to %s",
    (state) => {
      expect(
        resolveAgentKind({
          remembered: "claudeCode",
          availability: { ...ALL_READY, claudeCode: state },
        }),
      ).toBe("reintersect");
    },
  );
});

describe("LastAgentKindStore", () => {
  const AVAILABILITY: AgentAvailabilityByKind = {
    reintersect: "ready",
    claudeCode: "ready",
    codex: "connect",
  };

  it("round-trips the agent through the user-scoped key", () => {
    const store = new LastAgentKindStore(USER_ID);

    store.set("claudeCode");

    expect(localStorage.setItem).toHaveBeenCalledWith(
      `reintersect::preferences::agent-kind::${USER_ID}`,
      JSON.stringify("claudeCode"),
    );
    expect(lastAgentKindStorageKey(USER_ID)).toBe(
      `reintersect::preferences::agent-kind::${USER_ID}`,
    );
    expect(store.remembered).toBe("claudeCode");
    expect(store.resolve(AVAILABILITY)).toBe("claudeCode");
    expect(new LastAgentKindStore(OTHER_USER_ID).remembered).toBeUndefined();
  });

  it("falls back when the remembered agent is not ready", () => {
    const store = new LastAgentKindStore(USER_ID);

    store.set("codex");

    expect(store.resolve(AVAILABILITY)).toBe("reintersect");
  });

  it.each([
    ["an unknown agent", JSON.stringify("gemini")],
    ["an object", JSON.stringify({ kind: "codex" })],
  ])("ignores storage holding %s", (_label, raw) => {
    vi.mocked(localStorage.getItem).mockReturnValue(raw);

    expect(new LastAgentKindStore(USER_ID).remembered).toBeUndefined();
    expect(new LastAgentKindStore(USER_ID).resolve(AVAILABILITY)).toBe("reintersect");
  });

  it("ignores storage that is not valid JSON", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(localStorage.getItem).mockReturnValue("not json");

    expect(new LastAgentKindStore(USER_ID).resolve(AVAILABILITY)).toBe("reintersect");
  });
});
