import { QueryClient } from "@tanstack/svelte-query";
import { describe, expect, it, vi } from "vitest";
import {
  availableModelsQueryKey,
  refreshAvailableModels,
} from "$lib/components/agents/composer/modelQueries";

vi.mock("$lib/effect", () => ({
  eq: { queryOptions: (options: unknown) => options },
  ModelRPCClient: {},
}));

const USER_ID = "user_1";
const OTHER_USER_ID = "user_2";

const seedAvailableModels = async (userId: string) => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { refetchOnMount: false } },
  });
  const queryFn = vi.fn().mockResolvedValue({ models: [], availableVendors: {} });

  await queryClient.fetchQuery({ queryKey: availableModelsQueryKey(userId), queryFn });

  return { queryClient, queryFn };
};

describe("availableModelsQueryKey", () => {
  it("scopes the key by user id", () => {
    expect(availableModelsQueryKey(USER_ID)).toEqual(["available-models", USER_ID]);
  });

  it("gives two users separate keys", () => {
    expect(availableModelsQueryKey(USER_ID)).not.toEqual(availableModelsQueryKey(OTHER_USER_ID));
  });
});

describe("refreshAvailableModels", () => {
  it("refetches an entry that has no observers", async () => {
    const { queryClient, queryFn } = await seedAvailableModels(USER_ID);

    await refreshAvailableModels(queryClient, USER_ID);

    expect(queryFn).toHaveBeenCalledTimes(2);
  });

  it("refetches where a plain invalidation would not, because refetchOnMount is off", async () => {
    const { queryClient, queryFn } = await seedAvailableModels(USER_ID);

    await queryClient.invalidateQueries({ queryKey: availableModelsQueryKey(USER_ID) });

    expect(queryFn).toHaveBeenCalledTimes(1);
  });

  it("leaves another user's entry alone", async () => {
    const { queryClient, queryFn } = await seedAvailableModels(USER_ID);

    await refreshAvailableModels(queryClient, OTHER_USER_ID);

    expect(queryFn).toHaveBeenCalledTimes(1);
  });
});
