import { cleanup, render, waitFor } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import AgentPrefetches from "./AgentPrefetches.svelte";

const mocks = vi.hoisted(() => ({ refresh: vi.fn(), standardErrorHandler: vi.fn() }));
const providers = $state({
  complete: false,
  current: [] as { id: string; refreshFailedAt?: number | null; updatedAt: number }[],
});

vi.mock("@reintersect/zero", () => ({
  getInitialAgentSidebarConversationsPageQuery: vi.fn(),
  queries: { ai: { modelProviders: vi.fn() } },
}));
vi.mock("@reintersect/zero-svelte", () => ({
  usePrefetch: vi.fn(),
  useZeroQuery: () => providers,
}));
vi.mock("@tanstack/svelte-query", () => ({ useQueryClient: () => ({}) }));
vi.mock("$lib/components/agents/composer", () => ({ refreshAvailableModels: mocks.refresh }));
vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ userId: "user-1" }),
}));
vi.mock("$lib/utils", () => ({ standardErrorHandler: mocks.standardErrorHandler }));

beforeEach(() => {
  providers.complete = false;
  providers.current = [];
  mocks.refresh.mockReset().mockResolvedValue(undefined);
  mocks.standardErrorHandler.mockReset();
});

afterEach(cleanup);

it("refreshes models when Zero confirms connection, reconnection, or disconnection", async () => {
  render(AgentPrefetches);
  await tick();
  expect(mocks.refresh).not.toHaveBeenCalled();

  providers.complete = true;
  await waitFor(() => expect(mocks.refresh).toHaveBeenCalledTimes(1));

  providers.current = [{ id: "codex", refreshFailedAt: null, updatedAt: 1 }];
  await waitFor(() => expect(mocks.refresh).toHaveBeenCalledTimes(2));

  providers.current = [{ id: "codex", refreshFailedAt: null, updatedAt: 2 }];
  await tick();
  expect(mocks.refresh).toHaveBeenCalledTimes(2);

  providers.current = [{ id: "codex", refreshFailedAt: 3, updatedAt: 3 }];
  await waitFor(() => expect(mocks.refresh).toHaveBeenCalledTimes(3));

  providers.current = [{ id: "codex", refreshFailedAt: null, updatedAt: 4 }];
  await waitFor(() => expect(mocks.refresh).toHaveBeenCalledTimes(4));

  providers.current = [];
  await waitFor(() => expect(mocks.refresh).toHaveBeenCalledTimes(5));
});

it("keeps background refresh failures quiet and refreshes the next provider revision", async () => {
  mocks.refresh.mockRejectedValueOnce(new Error("Request interrupted"));
  providers.complete = true;
  render(AgentPrefetches);

  await waitFor(() => expect(mocks.refresh).toHaveBeenCalledTimes(1));
  await tick();
  expect(mocks.standardErrorHandler).not.toHaveBeenCalled();

  providers.current = [{ id: "codex", updatedAt: 1 }];
  await waitFor(() => expect(mocks.refresh).toHaveBeenCalledTimes(2));
});
