import type { ModelDetails } from "@reintersect/effect/schema";
import { cleanup, render } from "@testing-library/svelte";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { lastAgentModelStorageKey } from "$lib/preferences/agentModel.svelte";
import ModelSelector from "./ModelSelector.svelte";
import ModelSelectorFixture from "./ModelSelectorFixture.svelte";

interface MenuProps {
  readonly models: readonly ModelDetails[];
  readonly showProviderIcon: boolean;
  readonly showChevron: boolean;
}

interface EffortProps {
  readonly showChevron: boolean;
}

const menu = vi.hoisted(() => ({ props: undefined as MenuProps | undefined }));
const effort = vi.hoisted(() => ({ props: undefined as EffortProps | undefined }));

vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ userId: "model-selector-test" }),
}));
vi.mock("@reintersect/zero-svelte", () => ({
  useZero: () => ({}),
  useZeroQuery: () => ({ current: undefined }),
}));
vi.mock("./modelQueries", () => ({ availableModelsQueryOptions: () => ({}) }));
vi.mock("./ModelMenu.svelte", () => ({
  default: (_anchor: unknown, props: MenuProps) => {
    menu.props = props;
  },
}));
vi.mock("./ReasoningEffortSelector.svelte", () => ({
  default: (_anchor: unknown, props: EffortProps) => {
    effort.props = props;
  },
}));
const query = $state({
  data: {
    models: [{ id: "test-model", provider: "OpenAICodex", reasoningEfforts: ["low", "medium"] }],
  },
});

vi.mock("@tanstack/svelte-query", () => ({
  createQuery: () => ({
    get data() {
      return query.data;
    },
    isLoading: false,
  }),
}));

const CLAUDE = { id: "claude-a", provider: "AnthropicClaudeCode", reasoningEfforts: ["high"] };
const CLAUDE_REMEMBERED = {
  id: "claude-b",
  provider: "AnthropicClaudeCode",
  reasoningEfforts: ["low"],
};
const CODEX = { id: "codex-a", provider: "OpenAICodex", reasoningEfforts: ["medium"] };

const menuModelIds = () => menu.props?.models.map((model) => model.id);

beforeEach(() => {
  localStorage.clear();
  menu.props = undefined;
  effort.props = undefined;
  query.data = {
    models: [{ id: "test-model", provider: "OpenAICodex", reasoningEfforts: ["low", "medium"] }],
  };
});

afterEach(cleanup);

it("initializes a replacement new-chat session even when the chat ID stays undefined", async () => {
  const firstSession = vi.fn();
  const nextSession = vi.fn();
  const view = render(ModelSelectorFixture, { onModelChange: firstSession });

  await vi.waitFor(() =>
    expect(firstSession).toHaveBeenCalledWith("test-model", "OpenAICodex", "low"),
  );
  await view.rerender({ onModelChange: nextSession });

  await vi.waitFor(() =>
    expect(nextSession).toHaveBeenCalledWith("test-model", "OpenAICodex", "low"),
  );
});

it("replaces the initial fixture selection when a newly connected provider supplies real models", async () => {
  const fixture = {
    id: "fixture:echo",
    provider: "AnthropicClaudeCode",
    reasoningEfforts: ["low"],
  };
  query.data = { models: [fixture] };
  const onModelChange = vi.fn();
  render(ModelSelectorFixture, { onModelChange });

  await vi.waitFor(() =>
    expect(onModelChange).toHaveBeenLastCalledWith("fixture:echo", "AnthropicClaudeCode", "low"),
  );
  query.data = {
    models: [{ id: "codex-model", provider: "OpenAICodex", reasoningEfforts: ["medium"] }, fixture],
  };

  await vi.waitFor(() =>
    expect(onModelChange).toHaveBeenLastCalledWith("codex-model", "OpenAICodex", "medium"),
  );
});

it("offers every provider's models to the Reintersect agent with provider icons", async () => {
  query.data = { models: [CLAUDE, CODEX] };
  render(ModelSelectorFixture, { onModelChange: vi.fn() });

  await vi.waitFor(() => expect(menuModelIds()).toEqual(["claude-a", "codex-a"]));
  expect(menu.props?.showProviderIcon).toBe(true);
});

it("passes the chevron option to the model and reasoning effort menus", async () => {
  render(ModelSelector, { onModelChange: vi.fn(), showChevron: true });

  await vi.waitFor(() => expect(menu.props?.showChevron).toBe(true));
  expect(effort.props?.showChevron).toBe(true);
});

it("narrows a harness agent to its provider's models and drops the trigger icon", async () => {
  query.data = { models: [CLAUDE, CODEX] };
  const onModelChange = vi.fn();
  render(ModelSelectorFixture, { onModelChange, agent: "codex" });

  await vi.waitFor(() =>
    expect(onModelChange).toHaveBeenLastCalledWith("codex-a", "OpenAICodex", "medium"),
  );
  expect(menuModelIds()).toEqual(["codex-a"]);
  expect(menu.props?.showProviderIcon).toBe(false);
});

it("switches to the new agent's remembered model when the agent changes", async () => {
  localStorage.setItem(
    lastAgentModelStorageKey("model-selector-test", "claudeCode"),
    JSON.stringify({ modelId: "claude-b", provider: "AnthropicClaudeCode" }),
  );
  query.data = { models: [CODEX, CLAUDE, CLAUDE_REMEMBERED] };
  const onModelChange = vi.fn();
  const view = render(ModelSelectorFixture, { onModelChange, agent: "reintersect" });

  await vi.waitFor(() =>
    expect(onModelChange).toHaveBeenLastCalledWith("codex-a", "OpenAICodex", "medium"),
  );
  await view.rerender({ onModelChange, agent: "claudeCode" });

  await vi.waitFor(() =>
    expect(onModelChange).toHaveBeenLastCalledWith("claude-b", "AnthropicClaudeCode", "low"),
  );
  expect(menuModelIds()).toEqual(["claude-a", "claude-b"]);
});

it("switches to the new agent's default model when it has none remembered", async () => {
  query.data = { models: [CLAUDE, CODEX] };
  const onModelChange = vi.fn();
  const view = render(ModelSelectorFixture, { onModelChange, agent: "claudeCode" });

  await vi.waitFor(() =>
    expect(onModelChange).toHaveBeenLastCalledWith("claude-a", "AnthropicClaudeCode", "high"),
  );
  await view.rerender({ onModelChange, agent: "codex" });

  await vi.waitFor(() =>
    expect(onModelChange).toHaveBeenLastCalledWith("codex-a", "OpenAICodex", "medium"),
  );
  expect(menuModelIds()).toEqual(["codex-a"]);
});
