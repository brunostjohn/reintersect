import type { ModelProvider } from "@reintersect/database/browser";
import type { ModelDetails } from "@reintersect/effect/schema";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  lastAgentKindStorageKey,
  lastAgentModelStorageKey,
} from "$lib/preferences/agentModel.svelte";
import { useExecuteIntent } from "./executeIntent.svelte";

const USER_ID = "user-1";

const state = vi.hoisted(() => ({
  harnessFlag: true,
  loading: false,
  connected: [] as ModelProvider[],
  stale: [] as ModelProvider[],
  models: [] as ModelDetails[] | undefined,
}));

const execute = vi.hoisted(() => vi.fn(() => Promise.resolve(true)));

vi.mock("$lib/hooks/useFeatureFlag.svelte", () => ({
  useFeatureFlag: (flag: () => string) => ({
    get flagValue() {
      return flag() === "agent-harnesses" ? state.harnessFlag : true;
    },
  }),
}));
vi.mock("$lib/components/agents/hooks", () => ({
  useModelProviderGate: () => ({
    get loading() {
      return state.loading;
    },
    blockedBy: undefined,
    get connectedProviders() {
      return state.connected;
    },
    get staleProviders() {
      return state.stale;
    },
  }),
}));
vi.mock("@tanstack/svelte-query", () => ({
  createQuery: () => ({
    get data() {
      return state.models === undefined ? undefined : { models: state.models };
    },
  }),
}));
vi.mock("$lib/components/agents/composer/modelQueries", () => ({
  availableModelsQueryOptions: () => ({}),
}));
vi.mock("$lib/components/agents/composer", async () => ({
  DefaultAgentModelStore: (await import("$lib/components/agents/composer/defaultAgentModel.svelte"))
    .DefaultAgentModelStore,
}));
vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ userId: USER_ID }),
}));
vi.mock("$lib/hooks/useExecutePost.svelte", () => ({ useExecutePost: () => execute }));
vi.mock("$lib/components/connect/circleWritable.svelte", () => ({
  useCircleWritable: () => ({ current: true }),
}));
vi.mock("$lib/preferences", () => ({
  useAgentNoun: () => ({ lower: "agent", lowerPlural: "agents", titlePlural: "Agents" }),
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
  model("OpenAICodex", "gpt-5.4"),
];

const remember = (kind: string) =>
  localStorage.setItem(lastAgentKindStorageKey(USER_ID), JSON.stringify(kind));

const onOpenDialog = vi.fn();

const intent = () =>
  useExecuteIntent(() => ({
    postId: "post-1",
    teamId: "team-1",
    source: "actions_bar",
    onOpenDialog,
  }));

beforeEach(() => {
  state.harnessFlag = true;
  state.loading = false;
  state.connected = ["AnthropicClaudeCode", "OpenAICodex"];
  state.stale = [];
  state.models = MODELS;
  localStorage.setItem(
    lastAgentModelStorageKey(USER_ID, "claudeCode"),
    JSON.stringify({ modelId: "claude-sonnet-5", provider: "AnthropicClaudeCode" }),
  );
  localStorage.setItem(
    lastAgentModelStorageKey(USER_ID),
    JSON.stringify({ modelId: "gpt-5.4", provider: "OpenAICodex", reasoningEffort: "high" }),
  );
});

afterEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});

describe("useExecuteIntent", () => {
  it("opens the dialog on a plain click", async () => {
    remember("claudeCode");

    await intent().request({ skipDialog: false });

    expect(onOpenDialog).toHaveBeenCalledOnce();
    expect(execute).not.toHaveBeenCalled();
  });

  it("runs alt-click on the remembered agent with that agent's model and names it", async () => {
    remember("claudeCode");
    const current = intent();

    expect(current.label).toBe("Execute with Claude Code");

    await current.request({ skipDialog: true, focusReplyId: "reply-1" });

    expect(onOpenDialog).not.toHaveBeenCalled();
    expect(execute).toHaveBeenCalledWith({
      postId: "post-1",
      teamId: "team-1",
      agent: "claudeCode",
      model: {
        modelId: "claude-sonnet-5",
        provider: "AnthropicClaudeCode",
        reasoningEffort: "low",
      },
      source: "actions_bar",
      focusReplyId: "reply-1",
      skippedDialog: true,
    });
  });

  it("keeps a remembered Codex run on Codex models only", async () => {
    remember("codex");

    await intent().request({ skipDialog: true });

    expect(execute).toHaveBeenCalledWith(
      expect.objectContaining({
        agent: "codex",
        model: { modelId: "gpt-5.6-sol", provider: "OpenAICodex", reasoningEffort: "low" },
      }),
    );
  });

  it.each([
    ["not connected", ["AnthropicClaudeCode"], []],
    ["needing to reconnect", ["AnthropicClaudeCode", "OpenAICodex"], ["OpenAICodex"]],
  ] as const)(
    "falls back to Reintersect when the remembered agent is %s",
    async (_case, connected, stale) => {
      remember("codex");
      state.connected = [...connected];
      state.stale = [...stale];
      const current = intent();

      expect(current.label).toBe("Execute with agent");

      await current.request({ skipDialog: true });

      expect(execute).toHaveBeenCalledWith(
        expect.objectContaining({
          agent: "reintersect",
          model: { modelId: "gpt-5.4", provider: "OpenAICodex", reasoningEffort: "high" },
        }),
      );
    },
  );

  it("opens the dialog while connections are still loading", async () => {
    remember("claudeCode");
    state.loading = true;

    await intent().request({ skipDialog: true });

    expect(onOpenDialog).toHaveBeenCalledOnce();
    expect(execute).not.toHaveBeenCalled();
  });

  it("opens the dialog when the remembered agent has no models to run on", async () => {
    remember("claudeCode");
    state.models = MODELS.filter(({ provider }) => provider === "OpenAICodex");

    await intent().request({ skipDialog: true });

    expect(onOpenDialog).toHaveBeenCalledOnce();
    expect(execute).not.toHaveBeenCalled();
  });

  it("ignores the remembered agent while the flag is off", async () => {
    remember("claudeCode");
    state.harnessFlag = false;
    const current = intent();

    expect(current.label).toBe("Execute with agent");

    await current.request({ skipDialog: true });

    expect(execute).toHaveBeenCalledWith(
      expect.objectContaining({
        agent: "reintersect",
        model: { modelId: "gpt-5.4", provider: "OpenAICodex", reasoningEffort: "high" },
      }),
    );
  });
});
