import { dehydrate, hydrate, QueryClient } from "@tanstack/svelte-query";
import { describe, expect, it, vi } from "vitest";
import {
  availableModelsQueryKey,
  refreshAvailableModels,
} from "$lib/components/agents/composer/modelQueries";

const mocks = vi.hoisted(() => ({ queryFn: vi.fn() }));

vi.mock("$lib/effect", () => ({
  eq: {
    queryOptions: (options: object) => ({ ...options, queryFn: mocks.queryFn }),
  },
  ModelRPCClient: {},
}));

const USER_ID = "user_1";
const REAL_MODELS = { models: ["gpt-6-sol"] };
const FIXTURES = { models: ["fixture:echo"] };

const makeClient = () =>
  new QueryClient({ defaultOptions: { queries: { refetchOnMount: false, retry: false } } });

describe("refreshAvailableModels", () => {
  it("refetches an inactive entry with the current query function", async () => {
    const client = makeClient();
    client.setQueryData(availableModelsQueryKey(USER_ID), FIXTURES);
    mocks.queryFn.mockReset().mockResolvedValue(REAL_MODELS);

    await refreshAvailableModels(client, USER_ID);

    expect(client.getQueryData(availableModelsQueryKey(USER_ID))).toEqual(REAL_MODELS);
  });

  it("rebuilds a hydrated entry that has no query function", async () => {
    const previous = makeClient();
    previous.setQueryData(availableModelsQueryKey(USER_ID), FIXTURES);
    const client = makeClient();
    hydrate(client, dehydrate(previous));
    mocks.queryFn.mockReset().mockResolvedValue(REAL_MODELS);

    await refreshAvailableModels(client, USER_ID);

    expect(client.getQueryData(availableModelsQueryKey(USER_ID))).toEqual(REAL_MODELS);
  });

  it("fetches even if no model query existed before connection", async () => {
    const client = makeClient();
    mocks.queryFn.mockReset().mockResolvedValue(REAL_MODELS);

    await refreshAvailableModels(client, USER_ID);

    expect(client.getQueryData(availableModelsQueryKey(USER_ID))).toEqual(REAL_MODELS);
  });

  it("restarts a pre-connection request even when it has no previous data", async () => {
    const client = makeClient();
    const oldResponse = Promise.withResolvers<typeof FIXTURES>();
    const initial = client.prefetchQuery({
      queryKey: availableModelsQueryKey(USER_ID),
      queryFn: () => oldResponse.promise,
    });
    mocks.queryFn.mockReset().mockResolvedValue(REAL_MODELS);

    await refreshAvailableModels(client, USER_ID);
    oldResponse.resolve(FIXTURES);
    await initial;

    expect(client.getQueryData(availableModelsQueryKey(USER_ID))).toEqual(REAL_MODELS);
  });

  it.each([true, false])(
    "overlapping refreshes both wait for fresh data (cached: %s)",
    async (cached) => {
      const client = makeClient();
      if (cached) client.setQueryData(availableModelsQueryKey(USER_ID), FIXTURES);
      const oldResponse = Promise.withResolvers<typeof FIXTURES>();
      const newResponse = Promise.withResolvers<typeof REAL_MODELS>();
      mocks.queryFn
        .mockReset()
        .mockReturnValueOnce(oldResponse.promise)
        .mockReturnValueOnce(newResponse.promise);
      const completed = vi.fn();

      const first = refreshAvailableModels(client, USER_ID);
      void first.then(completed);
      const second = refreshAvailableModels(client, USER_ID);
      await Promise.resolve();
      expect(completed).not.toHaveBeenCalled();

      newResponse.resolve(REAL_MODELS);
      expect(await Promise.all([first, second])).toEqual([REAL_MODELS, REAL_MODELS]);
      oldResponse.resolve(FIXTURES);
      expect(client.getQueryData(availableModelsQueryKey(USER_ID))).toEqual(REAL_MODELS);
    },
  );

  it("rejects a failed refresh instead of reporting stale fixtures as refreshed", async () => {
    const client = makeClient();
    client.setQueryData(availableModelsQueryKey(USER_ID), FIXTURES);
    mocks.queryFn.mockReset().mockRejectedValue(new Error("offline"));

    await expect(refreshAvailableModels(client, USER_ID)).rejects.toThrow("offline");
    expect(client.getQueryState(availableModelsQueryKey(USER_ID))?.status).toBe("error");
  });

  it("leaves another user's cached models alone", async () => {
    const client = makeClient();
    client.setQueryData(availableModelsQueryKey("other-user"), FIXTURES);
    mocks.queryFn.mockReset().mockResolvedValue(REAL_MODELS);

    await refreshAvailableModels(client, USER_ID);

    expect(client.getQueryData(availableModelsQueryKey("other-user"))).toEqual(FIXTURES);
  });
});
