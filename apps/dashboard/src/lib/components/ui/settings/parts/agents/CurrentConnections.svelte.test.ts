import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import CurrentConnections from "$lib/components/ui/settings/parts/agents/CurrentConnections.svelte";
import { resetConnectedProviders } from "$lib/components/ui/settings/parts/agents/connectedProviders.test-state.svelte";

vi.mock("@reintersect/zero", () => ({
  queries: { ai: { modelProviders: vi.fn() } },
  mutators: { ai: { disconnectProvider: vi.fn() } },
}));

vi.mock("@reintersect/zero-svelte", () => ({
  useZero: () => ({
    mutate: vi.fn(() => ({ client: Promise.resolve(), server: Promise.resolve() })),
  }),
}));

vi.mock("$lib/components/zero", async () => {
  const { connectedProviders } = await import(
    "$lib/components/ui/settings/parts/agents/connectedProviders.test-state.svelte"
  );

  return { useZeroQuery: () => connectedProviders };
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

const CONNECTED = [
  {
    provider: "AnthropicClaudeCode",
    accountEmail: "bruno@reintersect.com",
    createdAt: Date.now(),
    refreshFailedAt: null,
  },
];

beforeEach(() => {
  cleanup();
  resetConnectedProviders();
});

describe("CurrentConnections", () => {
  it("shows skeleton rows while loading, not an empty list", () => {
    resetConnectedProviders({ loading: true });

    render(CurrentConnections);

    expect(screen.getAllByTestId("provider-skeleton-row").length).toBeGreaterThan(0);
    expect(screen.queryByText("Add provider")).toBeNull();
  });

  it("shows a retryable error instead of failing silently", async () => {
    const refetch = vi.fn();
    resetConnectedProviders({ error: new Error("offline"), refetch });

    render(CurrentConnections);

    expect(screen.getByTestId("providers-error")).toBeTruthy();

    await fireEvent.click(screen.getByRole("button", { name: /Try again/ }));
    expect(refetch).toHaveBeenCalledOnce();
  });

  it("prefers the error over the rows it might still hold", () => {
    resetConnectedProviders({ current: CONNECTED, error: new Error("offline") });

    render(CurrentConnections);

    expect(screen.getByTestId("providers-error")).toBeTruthy();
    expect(screen.queryByText("Claude Code")).toBeNull();
  });

  it("keeps showing rows while refreshing, and says so once the hint is due", async () => {
    vi.useFakeTimers();
    resetConnectedProviders({ current: CONNECTED, incompleteWithData: true });

    render(CurrentConnections);

    expect(screen.queryByTestId("providers-refreshing")).toBeNull();

    await vi.advanceTimersByTimeAsync(600);
    expect(screen.getByTestId("providers-refreshing")).toBeTruthy();
    expect(screen.getByText("bruno@reintersect.com")).toBeTruthy();

    vi.useRealTimers();
  });

  it("keeps the hint up for as long as the sync is unconfirmed", async () => {
    vi.useFakeTimers();
    resetConnectedProviders({ current: CONNECTED, incompleteWithData: true });

    render(CurrentConnections);

    await vi.advanceTimersByTimeAsync(600);
    expect(screen.getByTestId("providers-refreshing")).toBeTruthy();

    await vi.advanceTimersByTimeAsync(60_000);
    expect(screen.getByTestId("providers-refreshing")).toBeTruthy();
    expect(screen.getByText("bruno@reintersect.com")).toBeTruthy();

    vi.useRealTimers();
  });

  it("clears the hint the moment the sync confirms", async () => {
    vi.useFakeTimers();
    resetConnectedProviders({ current: CONNECTED, incompleteWithData: true });

    render(CurrentConnections);

    await vi.advanceTimersByTimeAsync(600);
    expect(screen.getByTestId("providers-refreshing")).toBeTruthy();

    resetConnectedProviders({ current: CONNECTED, incompleteWithData: false });
    await vi.advanceTimersByTimeAsync(0);

    expect(screen.queryByTestId("providers-refreshing")).toBeNull();

    vi.useRealTimers();
  });

  it("renders the account label for a connected provider", () => {
    resetConnectedProviders({ current: CONNECTED });

    render(CurrentConnections);

    expect(screen.getByText("bruno@reintersect.com")).toBeTruthy();
    expect(screen.getByText("bruno@reintersect.com · Connected just now")).toBeTruthy();
    expect(screen.getByText("Connected just now")).toBeTruthy();
  });

  it("flags a provider whose refresh was rejected", () => {
    resetConnectedProviders({
      current: [{ ...CONNECTED[0], refreshFailedAt: Date.now() }],
    });

    render(CurrentConnections);

    expect(screen.getByText("Needs reconnection")).toBeTruthy();
  });

  it("does not flag a healthy provider", () => {
    resetConnectedProviders({ current: CONNECTED });

    render(CurrentConnections);

    expect(screen.queryByText("Needs reconnection")).toBeNull();
  });

  it("puts the fix on the flagged row rather than only behind the menu", () => {
    resetConnectedProviders({
      current: [{ ...CONNECTED[0], refreshFailedAt: Date.now() }],
    });

    render(CurrentConnections);

    expect(screen.getByRole("button", { name: "Reconnect Claude Code" })).toBeTruthy();
  });

  it("does not offer Reconnect on a healthy row", () => {
    resetConnectedProviders({ current: CONNECTED });

    render(CurrentConnections);

    expect(screen.queryByRole("button", { name: /Reconnect/ })).toBeNull();
  });

  it("still offers the Add row when nothing is connected", () => {
    resetConnectedProviders();

    render(CurrentConnections);

    expect(screen.getByText("Add provider")).toBeTruthy();
  });
});
