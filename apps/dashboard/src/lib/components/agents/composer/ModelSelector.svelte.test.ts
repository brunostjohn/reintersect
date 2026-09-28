import { cleanup, render } from "@testing-library/svelte";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import ModelSelectorFixture from "./ModelSelectorFixture.svelte";

vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ userId: "model-selector-test" }),
}));
vi.mock("@reintersect/zero-svelte", () => ({
  useZero: () => ({}),
  useZeroQuery: () => ({ current: undefined }),
}));
vi.mock("./modelQueries", () => ({ availableModelsQueryOptions: () => ({}) }));
vi.mock("./ModelMenu.svelte", () => ({ default: () => {} }));
vi.mock("./ReasoningEffortSelector.svelte", () => ({ default: () => {} }));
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

beforeEach(() => {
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
