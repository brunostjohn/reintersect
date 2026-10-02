import type { ConversationType, ModelProvider } from "@reintersect/database/browser";
import type { ModelDetails } from "@reintersect/effect/schema";
import { afterEach, describe, expect, it, vi } from "vitest";
import { lastAgentModelStorageKey } from "$lib/preferences/agentModel.svelte";
import { DefaultAgentModelStore } from "./defaultAgentModel.svelte";

const USER_ID = "default-model-test";

const query = vi.hoisted(() => ({ models: undefined as ModelDetails[] | undefined }));

vi.mock("./modelQueries", () => ({ availableModelsQueryOptions: () => ({}) }));
vi.mock("@tanstack/svelte-query", () => ({
  createQuery: () => ({
    get data() {
      return query.models === undefined ? undefined : { models: query.models };
    },
    isLoading: false,
    isError: false,
  }),
}));

const model = (provider: ModelProvider, id: string): ModelDetails => ({
  provider,
  id,
  displayName: id,
  reasoningEfforts: ["low", "high"],
});

const MODELS = [
  model("AnthropicClaudeCode", "claude-opus-5-5"),
  model("AnthropicClaudeCode", "claude-sonnet-5"),
  model("OpenAICodex", "gpt-5.6-sol"),
];

const remember = (agent: ConversationType, modelId: string, provider: ModelProvider) =>
  localStorage.setItem(
    lastAgentModelStorageKey(USER_ID, agent),
    JSON.stringify({ modelId, provider }),
  );

afterEach(() => {
  localStorage.clear();
  query.models = undefined;
});

describe("DefaultAgentModelStore", () => {
  it("has no selection until the models load", () => {
    const store = new DefaultAgentModelStore(USER_ID);

    expect(store.ready).toBe(false);
    expect(store.selection).toBeUndefined();
  });

  it("offers Reintersect every model and its own remembered one", () => {
    query.models = MODELS;
    remember("reintersect", "gpt-5.6-sol", "OpenAICodex");

    const store = new DefaultAgentModelStore(USER_ID);

    expect(store.models.map(({ id }) => id)).toEqual([
      "claude-opus-5-5",
      "claude-sonnet-5",
      "gpt-5.6-sol",
    ]);
    expect(store.selection).toEqual({
      modelId: "gpt-5.6-sol",
      provider: "OpenAICodex",
      reasoningEffort: "low",
    });
  });

  it("narrows a harness agent to its provider and ignores another agent's memory", () => {
    query.models = MODELS;
    remember("reintersect", "gpt-5.6-sol", "OpenAICodex");
    remember("claudeCode", "claude-sonnet-5", "AnthropicClaudeCode");

    const store = new DefaultAgentModelStore(USER_ID, () => "claudeCode");

    expect(store.models.map(({ id }) => id)).toEqual(["claude-opus-5-5", "claude-sonnet-5"]);
    expect(store.selection?.modelId).toBe("claude-sonnet-5");
  });

  it("remembers a choice under the agent it was made for", () => {
    query.models = MODELS;
    const store = new DefaultAgentModelStore(USER_ID, () => "codex");

    store.remember({ modelId: "gpt-5.6-sol", provider: "OpenAICodex", reasoningEffort: "high" });

    expect(localStorage.getItem(lastAgentModelStorageKey(USER_ID, "codex"))).toContain(
      "gpt-5.6-sol",
    );
    expect(localStorage.getItem(lastAgentModelStorageKey(USER_ID)) ?? "").not.toContain(
      "gpt-5.6-sol",
    );
  });
});
