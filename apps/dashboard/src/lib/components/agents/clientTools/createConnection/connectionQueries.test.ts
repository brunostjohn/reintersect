import type { Connection } from "@reintersect/backend/schema";
import { QueryClient, QueryObserver } from "@tanstack/svelte-query";
import { expect, it, vi } from "vitest";
import { connectionsQueryOptions } from "./connectionQueries";

const mocks = vi.hoisted(() => ({ queryFn: vi.fn<() => Promise<Connection[]>>() }));

vi.mock("$lib/effect", () => ({
  eq: {
    queryOptions: <T extends object>(options: T) => ({ ...options, queryFn: mocks.queryFn }),
  },
  ConnectionsRPCClient: {},
}));
vi.mock("$lib/components/connections", () => ({
  connectionsQueryKey: (memberId: string) => ["connections", "list", memberId],
}));

it("refetches cached connections when the agent tool remounts after workspace auth", async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { refetchOnMount: false, retry: false } },
  });
  const options = connectionsQueryOptions("member-1");
  mocks.queryFn.mockResolvedValueOnce([]);
  await client.fetchQuery(options);
  expect(client.getQueryData(options.queryKey)).toEqual([]);

  const account: Connection = {
    id: "workspace-account-1",
    toolkitSlug: "linear",
    toolkitName: "Linear",
    status: "ACTIVE",
    statusReason: null,
    isDisabled: false,
    createdAt: "2026-09-28T00:00:00Z",
    scope: "workspace",
  };
  mocks.queryFn.mockResolvedValueOnce([account]);
  const observer = new QueryObserver(client, options);
  const unsubscribe = observer.subscribe(() => undefined);

  try {
    await vi.waitFor(() => expect(observer.getCurrentResult().data).toEqual([account]));
    expect(mocks.queryFn).toHaveBeenCalledTimes(2);
  } finally {
    unsubscribe();
    client.clear();
  }
});
