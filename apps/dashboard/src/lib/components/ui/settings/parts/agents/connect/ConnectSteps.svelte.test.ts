import { QueryClient } from "@tanstack/svelte-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ConnectSteps from "$lib/components/ui/settings/parts/agents/connect/ConnectSteps.svelte";

const USER_ID = "user_1";

const DEVICE_FLOW = {
  _tag: "Device",
  userCode: "WDJB-XKFQ",
  verificationUrl: "https://auth.openai.com/codex/device",
  intervalSeconds: 5,
  expiresAt: Date.now() + 900_000,
} as const;

const mocks = vi.hoisted(() => ({
  copyTextToClipboard: vi.fn(),
  invalidateQueries: vi.fn(),
  cancelQueries: vi.fn().mockResolvedValue(undefined),
  fetchQuery: vi.fn().mockResolvedValue(undefined),
  begin: vi.fn(),
  client: undefined as QueryClient | undefined,
  poll: { data: undefined as unknown, error: null as unknown, isFetching: false },
}));

vi.mock("@reintersect/ui", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@reintersect/ui")>()),
  copyTextToClipboard: mocks.copyTextToClipboard,
}));

vi.mock("@sentry/sveltekit", () => ({ captureException: vi.fn() }));

vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ userId: USER_ID }),
}));

vi.mock("$lib/effect", () => ({
  eq: {
    mutationOptions: (options: object) => ({ ...options, mutationFn: mocks.begin }),
    queryOptions: (options: unknown) => options,
  },
  ModelRPCClient: {},
}));

vi.mock("@tanstack/svelte-query", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/svelte-query")>();

  return {
    ...actual,
    createMutation: (options: Parameters<typeof actual.createMutation>[0]) =>
      actual.createMutation(options, () => {
        if (!mocks.client) throw new Error("Missing test query client");

        return mocks.client;
      }),
    createQuery: () => mocks.poll,
    useQueryClient: () => ({
      invalidateQueries: mocks.invalidateQueries,
      cancelQueries: mocks.cancelQueries,
      fetchQuery: mocks.fetchQuery,
    }),
  };
});

beforeEach(() => {
  mocks.copyTextToClipboard.mockReset().mockResolvedValue(undefined);
  mocks.invalidateQueries.mockReset().mockResolvedValue(undefined);
  mocks.fetchQuery.mockReset().mockResolvedValue(undefined);
  mocks.begin.mockReset().mockResolvedValue({ flow: DEVICE_FLOW });
  mocks.client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  mocks.poll.data = { _tag: "Authorized", email: { _tag: "None" }, outcome: "Added" };
  vi.stubGlobal("open", vi.fn());
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("ConnectSteps", () => {
  it("refreshes the model list when the device flow reports an authorized connection", async () => {
    const onConnected = vi.fn();

    render(ConnectSteps, { provider: "OpenAICodex", owner: "personal", onConnected });

    await waitFor(() => expect(onConnected).toHaveBeenCalledExactlyOnceWith("Added"));

    expect(mocks.invalidateQueries).toHaveBeenCalledWith({
      queryKey: ["available-models", USER_ID],
      refetchType: "none",
    });
  });

  it("waits for the model refresh before returning to the composer", async () => {
    const refresh = Promise.withResolvers<void>();
    mocks.fetchQuery.mockReturnValue(refresh.promise);
    const onConnected = vi.fn();

    render(ConnectSteps, { provider: "OpenAICodex", owner: "personal", onConnected });

    await waitFor(() => expect(mocks.invalidateQueries).toHaveBeenCalledOnce());
    expect(onConnected).not.toHaveBeenCalled();

    refresh.resolve();
    await waitFor(() => expect(onConnected).toHaveBeenCalledOnce());
  });

  it("does not close a replacement flow when an old refresh finishes", async () => {
    const refresh = Promise.withResolvers<void>();
    mocks.fetchQuery.mockReturnValue(refresh.promise);
    const onConnected = vi.fn();
    const view = render(ConnectSteps, { provider: "OpenAICodex", owner: "personal", onConnected });

    await waitFor(() => expect(mocks.invalidateQueries).toHaveBeenCalledOnce());
    view.unmount();
    refresh.resolve();
    await waitFor(() => expect(mocks.client?.isMutating()).toBe(0));

    expect(onConnected).not.toHaveBeenCalled();
  });

  it("keeps auth connected and retries only model loading after a refresh failure", async () => {
    mocks.poll.data = { _tag: "Authorized", email: { _tag: "None" }, outcome: "Updated" };
    mocks.fetchQuery.mockRejectedValueOnce(new Error("offline"));
    const onConnected = vi.fn();
    render(ConnectSteps, { provider: "OpenAICodex", owner: "personal", onConnected });

    expect((await screen.findByRole("alert")).textContent).toContain("Your provider is connected");
    expect(onConnected).not.toHaveBeenCalled();
    await fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(onConnected).toHaveBeenCalledExactlyOnceWith("Updated"));
    expect(mocks.fetchQuery).toHaveBeenCalledTimes(2);
    expect(mocks.begin).toHaveBeenCalledOnce();
  });

  it("skips the personal model refresh for a workspace subscription", async () => {
    const onConnected = vi.fn();

    render(ConnectSteps, { provider: "OpenAICodex", owner: "workspace", onConnected });

    await waitFor(() => expect(onConnected).toHaveBeenCalledExactlyOnceWith("Added"));

    expect(mocks.invalidateQueries).not.toHaveBeenCalled();
    expect(mocks.fetchQuery).not.toHaveBeenCalled();
  });

  it("leaves the model list alone while the flow is still pending", async () => {
    mocks.poll.data = { _tag: "Pending" };

    const onConnected = vi.fn();

    render(ConnectSteps, { provider: "OpenAICodex", owner: "personal", onConnected });

    await waitFor(() => expect(mocks.copyTextToClipboard).not.toHaveBeenCalled());

    expect(onConnected).not.toHaveBeenCalled();
    expect(mocks.invalidateQueries).not.toHaveBeenCalled();
  });
});
