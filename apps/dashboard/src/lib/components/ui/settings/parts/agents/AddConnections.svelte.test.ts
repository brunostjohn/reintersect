import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AddConnections from "$lib/components/ui/settings/parts/agents/AddConnections.svelte";
import { setConnectedProviders } from "$lib/components/ui/settings/parts/agents/connectedProviders.test-state.svelte";

vi.mock("@reintersect/zero", () => ({
  queries: { ai: { modelProviders: vi.fn() } },
}));

vi.mock("$lib/components/zero", async () => {
  const { connectedProviders: providers } = await import(
    "$lib/components/ui/settings/parts/agents/connectedProviders.test-state.svelte"
  );

  return { useZeroQuery: () => providers };
});

vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ userId: "user_1" }),
}));

vi.mock("$lib/effect", () => ({
  eq: {
    mutationOptions: (options: unknown) => options,
    queryOptions: (options: unknown) => options,
  },
  ModelRPCClient: {},
}));

vi.mock("@tanstack/svelte-query", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/svelte-query")>();

  return {
    ...actual,
    createMutation: () => ({ isPending: false, mutate: vi.fn() }),
    createQuery: () => ({ data: undefined, error: null }),
    useQueryClient: () => ({ invalidateQueries: vi.fn() }),
  };
});

beforeEach(() => setConnectedProviders([]));

afterEach(cleanup);

const openMenu = async (label = "Add provider") => {
  const trigger = screen.getByText(label);

  await fireEvent.pointerDown(trigger, { pointerType: "mouse", button: 0 });
  await fireEvent.pointerUp(trigger, { pointerType: "mouse", button: 0 });
  await fireEvent.click(trigger, { detail: 1 });
};

describe("AddConnections", () => {
  it("offers the trigger while a provider is still unconnected", () => {
    setConnectedProviders([{ provider: "OpenAICodex" }]);

    render(AddConnections, { hasAnyProvidersConnected: true });

    expect(screen.getByText("Add provider")).toBeTruthy();
  });

  it("keeps the trigger once every provider is connected, so more accounts can be added", () => {
    setConnectedProviders([{ provider: "OpenAICodex" }, { provider: "AnthropicClaudeCode" }]);

    render(AddConnections, { hasAnyProvidersConnected: true });

    expect(screen.getByText("Add provider")).toBeTruthy();
  });

  it("names each provider plainly, even one that already has an account", async () => {
    setConnectedProviders([{ provider: "AnthropicClaudeCode" }]);

    render(AddConnections, { hasAnyProvidersConnected: true });

    await openMenu();

    expect(await screen.findByRole("menuitem", { name: "Claude Code" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "OpenAI Codex" })).toBeTruthy();
    expect(screen.queryByText(/Add another/)).toBeNull();
  });

  it("offers every provider by name when nothing is connected", async () => {
    render(AddConnections, { hasAnyProvidersConnected: false });

    await openMenu();

    expect(await screen.findByRole("menuitem", { name: /Claude Code/ })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: /OpenAI Codex/ })).toBeTruthy();
    expect(screen.queryByText(/Add another/)).toBeNull();
  });

  it("keeps the auth flow mounted when credentials sync before its success response", async () => {
    render(AddConnections, { hasAnyProvidersConnected: false });

    await openMenu();

    const item = await screen.findByRole("menuitem", { name: /Claude Code/ });
    await fireEvent.pointerDown(item, { pointerType: "mouse", button: 0 });
    await fireEvent.click(item);

    await waitFor(() => expect(screen.getByText("Connect Claude Code")).toBeTruthy());

    setConnectedProviders([{ provider: "AnthropicClaudeCode" }]);
    await tick();
    await waitFor(() => expect(screen.getByText("Connect Claude Code")).toBeTruthy());

    await fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByText("Connect Claude Code")).toBeNull());

    setConnectedProviders([]);
    await waitFor(() => expect(screen.getByText("Add provider")).toBeTruthy());

    expect(screen.queryByText("Connect Claude Code")).toBeNull();
  });

  it("names each provider plainly when adding a workspace subscription", async () => {
    setConnectedProviders([{ provider: "OpenAICodex" }]);

    render(AddConnections, { hasAnyProvidersConnected: true, owner: "workspace" });

    await openMenu("Add a subscription");

    expect(await screen.findByRole("menuitem", { name: "Claude Code" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "OpenAI Codex" })).toBeTruthy();
    expect(screen.queryByText(/Add another/)).toBeNull();
  });

  it("disables adding a workspace subscription at the limit", () => {
    render(AddConnections, {
      hasAnyProvidersConnected: true,
      owner: "workspace",
      disabled: true,
    });

    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Add a subscription" }).disabled,
    ).toBe(true);
  });
});
