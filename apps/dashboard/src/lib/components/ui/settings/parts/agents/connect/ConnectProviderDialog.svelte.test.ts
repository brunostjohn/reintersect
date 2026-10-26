import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ConnectProviderDialog from "$lib/components/ui/settings/parts/agents/connect/ConnectProviderDialog.svelte";

const DEVICE_FLOW = {
  _tag: "Device",
  userCode: "WDJB-XKFQ",
  verificationUrl: "https://auth.openai.com/codex/device",
  intervalSeconds: 5,
  expiresAt: Date.now() + 900_000,
} as const;

const mocks = vi.hoisted(() => ({
  createMutation: vi.fn(),
  mutate: vi.fn(),
  poll: { data: undefined as unknown, error: null as unknown, isFetching: false },
}));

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
    createMutation: (...args: unknown[]) => {
      mocks.createMutation(...args);

      return { isPending: false, mutate: mocks.mutate };
    },
    createQuery: () => mocks.poll,
    useQueryClient: () => ({ invalidateQueries: vi.fn() }),
  };
});

beforeEach(() => {
  mocks.poll.data = undefined;
  mocks.createMutation.mockClear();
  mocks.mutate.mockReset().mockImplementation((_preferredFlow, options) => {
    options?.onSuccess?.({ flow: DEVICE_FLOW });
  });
  vi.stubGlobal("open", vi.fn());
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("ConnectProviderDialog", () => {
  it("asks for a provider before starting auth and allows switching choices", async () => {
    render(ConnectProviderDialog, { open: true });

    expect(mocks.mutate).not.toHaveBeenCalled();
    await fireEvent.click(screen.getByRole("button", { name: "OpenAI Codex" }));
    await waitFor(() => expect(mocks.mutate).toHaveBeenCalledOnce());
    expect(screen.getByRole("heading", { name: "Connect OpenAI Codex" })).toBeTruthy();

    await fireEvent.click(screen.getByRole("button", { name: "Choose a different plan" }));
    await fireEvent.click(screen.getByRole("button", { name: "Claude Code" }));
    await waitFor(() => expect(mocks.mutate).toHaveBeenCalledTimes(2));
    expect(screen.getByRole("heading", { name: "Connect Claude Code" })).toBeTruthy();
  });

  it("steers a workspace subscription to a Team or Enterprise account", () => {
    render(ConnectProviderDialog, {
      provider: "AnthropicClaudeCode",
      open: true,
      owner: "workspace",
    });

    expect(
      screen.getByText("Use a Team or Enterprise account set up for Reintersect."),
    ).toBeTruthy();
  });

  it("primes nothing until the dialog is open", async () => {
    const { rerender } = render(ConnectProviderDialog, { provider: "OpenAICodex", open: false });

    expect(mocks.createMutation).not.toHaveBeenCalled();
    expect(mocks.mutate).not.toHaveBeenCalled();

    await rerender({ provider: "OpenAICodex", open: true });

    await waitFor(() => expect(mocks.mutate).toHaveBeenCalledOnce());
  });

  it("offers the device flow again after a one-off fall back to a link", async () => {
    const { rerender } = render(ConnectProviderDialog, { provider: "OpenAICodex", open: true });

    await waitFor(() => expect(screen.getByText("WDJB-XKFQ".slice(0, 1))).toBeTruthy());
    expect(mocks.mutate).toHaveBeenLastCalledWith(undefined, expect.anything());

    await fireEvent.click(screen.getByRole("button", { name: "Use a link instead" }));
    await waitFor(() => expect(mocks.mutate).toHaveBeenLastCalledWith("Paste", expect.anything()));

    await rerender({ provider: "OpenAICodex", open: false });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await rerender({ provider: "OpenAICodex", open: true });

    await waitFor(() =>
      expect(mocks.mutate).toHaveBeenLastCalledWith(undefined, expect.anything()),
    );
  });
});

describe("ConnectProviderDialog after the provider approves", () => {
  const approve = (outcome: "Added" | "Updated") => {
    mocks.poll.data = { _tag: "Authorized", email: { _tag: "None" }, outcome };
  };

  it("says the account is already connected when adding one that already was", async () => {
    approve("Updated");

    render(ConnectProviderDialog, { provider: "OpenAICodex", open: true });

    expect(await screen.findByText("That account is already connected")).toBeTruthy();
    expect(
      screen.getByText(
        "To add a different OpenAI Codex account, sign out of chatgpt.com in this browser or use a private window, then connect again.",
      ),
    ).toBeTruthy();
    expect(screen.queryByText("WDJB-XKFQ".slice(0, 1))).toBeNull();

    await fireEvent.click(screen.getByRole("button", { name: "Done" }));

    await waitFor(() => expect(screen.queryByText("That account is already connected")).toBeNull());
  });

  it("names claude.ai as the place to sign out for Claude Code", async () => {
    approve("Updated");

    render(ConnectProviderDialog, { provider: "AnthropicClaudeCode", open: true });

    expect(await screen.findByText(/sign out of claude\.ai in this browser/)).toBeTruthy();
  });

  it("closes as usual when a reconnect refreshes the same account", async () => {
    approve("Updated");

    render(ConnectProviderDialog, { provider: "OpenAICodex", open: true, intent: "reconnect" });

    await waitFor(() =>
      expect(screen.queryByRole("heading", { name: "Connect OpenAI Codex" })).toBeNull(),
    );
    expect(screen.queryByText("That account is already connected")).toBeNull();
  });

  it("closes as usual when a new account is added", async () => {
    approve("Added");

    render(ConnectProviderDialog, { provider: "OpenAICodex", open: true });

    await waitFor(() =>
      expect(screen.queryByRole("heading", { name: "Connect OpenAI Codex" })).toBeNull(),
    );
    expect(screen.queryByText("That account is already connected")).toBeNull();
  });
});
