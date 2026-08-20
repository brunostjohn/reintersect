import { cleanup, render, waitFor } from "@testing-library/svelte";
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
    mutationOptions: (options: unknown) => options,
    queryOptions: (options: unknown) => options,
  },
  ModelRPCClient: {},
}));

vi.mock("@tanstack/svelte-query", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/svelte-query")>();

  return {
    ...actual,
    createMutation: () => ({
      isPending: false,
      mutate: (_preferredFlow: unknown, options?: { onSuccess?: (data: unknown) => void }) =>
        options?.onSuccess?.({ flow: DEVICE_FLOW }),
    }),
    createQuery: () => mocks.poll,
    useQueryClient: () => ({ invalidateQueries: mocks.invalidateQueries }),
  };
});

beforeEach(() => {
  mocks.copyTextToClipboard.mockReset().mockResolvedValue(undefined);
  mocks.invalidateQueries.mockReset();
  mocks.poll.data = { _tag: "Authorized" };
  vi.stubGlobal("open", vi.fn());
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("ConnectSteps", () => {
  it("refreshes the model list when the device flow reports an authorized connection", async () => {
    const onConnected = vi.fn();

    render(ConnectSteps, { provider: "OpenAICodex", onConnected });

    await waitFor(() => expect(onConnected).toHaveBeenCalledTimes(1));

    expect(mocks.invalidateQueries).toHaveBeenCalledWith({
      queryKey: ["available-models", USER_ID],
      refetchType: "all",
    });
  });

  it("leaves the model list alone while the flow is still pending", async () => {
    mocks.poll.data = { _tag: "Pending" };

    const onConnected = vi.fn();

    render(ConnectSteps, { provider: "OpenAICodex", onConnected });

    await waitFor(() => expect(mocks.copyTextToClipboard).not.toHaveBeenCalled());

    expect(onConnected).not.toHaveBeenCalled();
    expect(mocks.invalidateQueries).not.toHaveBeenCalled();
  });
});
