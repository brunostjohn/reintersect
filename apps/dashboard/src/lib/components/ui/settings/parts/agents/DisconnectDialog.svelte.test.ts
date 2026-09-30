import type { MutatorResultDetails } from "@reintersect/database/zero";
import { QueryClient } from "@tanstack/svelte-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import DisconnectDialogHost from "$lib/components/ui/settings/parts/agents/DisconnectDialog.test.svelte";

const USER_ID = "user_1";

const AUTH_ID = "auth_claude_2";

const mocks = vi.hoisted(() => ({
  disconnectProvider: vi.fn(),
  mutate: vi.fn(),
  queryFn: vi.fn(),
  standardErrorHandler: vi.fn(),
}));

vi.mock("@reintersect/zero", () => ({
  mutators: { ai: { disconnectProvider: mocks.disconnectProvider } },
}));

vi.mock("@reintersect/zero-svelte", async (importOriginal) => ({
  ...(await importOriginal()),
  useZero: () => ({ mutate: mocks.mutate }),
}));

vi.mock("@sentry/sveltekit", () => ({ captureException: vi.fn() }));

vi.mock("$lib/effect", () => ({
  eq: { queryOptions: (options: object) => ({ ...options, queryFn: mocks.queryFn }) },
  ModelRPCClient: {},
}));

vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ userId: USER_ID }),
}));

vi.mock("$lib/utils", async (importOriginal) => ({
  ...(await importOriginal<typeof import("$lib/utils")>()),
  standardErrorHandler: mocks.standardErrorHandler,
}));

const renderDialog = () => {
  const queryClient = new QueryClient();
  const invalidateQueries = vi.spyOn(queryClient, "invalidateQueries");
  const server = Promise.withResolvers<MutatorResultDetails>();

  mocks.mutate.mockReturnValue({
    client: Promise.resolve({ type: "success" }),
    server: server.promise,
  });

  render(DisconnectDialogHost, { id: AUTH_ID, provider: "AnthropicClaudeCode", queryClient });

  return { invalidateQueries, queryClient, server };
};

const clickDisconnect = () => fireEvent.click(screen.getByRole("button", { name: "Disconnect" }));

beforeEach(() => {
  mocks.disconnectProvider.mockReset();
  mocks.mutate.mockReset();
  mocks.queryFn.mockReset().mockResolvedValue({ models: [] });
  mocks.standardErrorHandler.mockReset();
});

afterEach(cleanup);

describe("DisconnectDialog", () => {
  it("disconnects the one account it was opened for", async () => {
    renderDialog();

    await clickDisconnect();

    await waitFor(() => expect(mocks.disconnectProvider).toHaveBeenCalledWith({ id: AUTH_ID }));
  });

  it("closes optimistically without touching the cached model list", async () => {
    const { invalidateQueries } = renderDialog();

    await clickDisconnect();
    await waitFor(() => expect(screen.queryByText("Disconnect Claude Code?")).toBeNull());

    expect(invalidateQueries).not.toHaveBeenCalled();
  });

  it("refreshes the model list once the server has committed the delete", async () => {
    const { queryClient, server } = renderDialog();

    await clickDisconnect();
    expect(mocks.queryFn).not.toHaveBeenCalled();
    server.resolve({ type: "success" });

    await waitFor(() =>
      expect(queryClient.getQueryData(["available-models", USER_ID])).toEqual({ models: [] }),
    );
  });

  it("surfaces a rejected disconnect and leaves the cached model list alone", async () => {
    const { invalidateQueries, server } = renderDialog();

    await clickDisconnect();
    server.resolve({ type: "error", error: { type: "app", message: "nope", details: undefined } });

    await waitFor(() => expect(mocks.standardErrorHandler).toHaveBeenCalledTimes(1));
    expect(invalidateQueries).not.toHaveBeenCalled();
  });
});
