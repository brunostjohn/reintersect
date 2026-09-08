import { flushSync } from "svelte";
import { beforeEach, expect, test, vi } from "vitest";
import { useSuggestionSignals } from "./useSuggestionSignals.svelte";

const mocks = vi.hoisted(() => {
  const settledQuery = () => ({
    current: [] as ReadonlyArray<unknown>,
    complete: true,
    loading: false,
    error: undefined as unknown,
  });

  return {
    queryOptions: vi.fn(),
    zeroQueries: {
      unfinished: settledQuery(),
      favourites: settledQuery(),
      unread: settledQuery(),
      decisions: settledQuery(),
      searches: settledQuery(),
      circles: settledQuery(),
      workspaceIntegrations: settledQuery(),
      posts: settledQuery(),
    },
    recentActivity: {
      data: undefined as { entries: ReadonlyArray<unknown> } | undefined,
      isPending: false,
    },
    repositories: {
      data: undefined as { repositories: ReadonlyArray<unknown> } | undefined,
      isPending: false,
    },
  };
});

type ZeroQueryStub = keyof typeof mocks.zeroQueries;

vi.mock("@reintersect/zero", () => ({
  queries: {
    ai: { unfinishedConversations: () => ({ stub: "unfinished" }) },
    circles: { myCircles: () => ({ stub: "circles" }) },
    favourites: { mine: () => ({ stub: "favourites" }) },
    integrations: { workspaceIntegrations: () => ({ stub: "workspaceIntegrations" }) },
    posts: {
      myActionOwnerDecisions: () => ({ stub: "decisions" }),
      myUnreadActivity: () => ({ stub: "unread" }),
      recent: () => ({ stub: "posts" }),
    },
    searches: () => ({ stub: "searches" }),
  },
}));

vi.mock("$lib/components/zero", () => ({
  useZeroQuery: (getQuery: () => { stub: ZeroQueryStub } | undefined, options: unknown) => {
    mocks.queryOptions(options);
    const query = getQuery();

    return query === undefined ? mocks.zeroQueries.posts : mocks.zeroQueries[query.stub];
  },
}));

vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ memberId: "memberone", orgId: "orgone" }),
}));

vi.mock("$lib/preferences", () => ({ useAgentNoun: () => ({ lower: "agent" }) }));

vi.mock("$lib/hooks", () => ({
  useFeatureFlag: () => ({ flagResolved: true, flagValue: true }),
  usePosthogIdentified: () => ({ current: true }),
}));

vi.mock("./suggestionQueries", () => ({
  recentActivityQueryOptions: () => ({ stub: "recentActivity" }),
  codingRepositoriesQueryOptions: () => ({ stub: "repositories" }),
}));

vi.mock("@tanstack/svelte-query", () => ({
  createQuery: (options: () => { stub: string }) =>
    options().stub === "recentActivity" ? mocks.recentActivity : mocks.repositories,
}));

const readReadiness = () => {
  const holder = $state({ startersSettled: false, continuityReady: false });
  const cleanup = $effect.root(() => {
    const signals = useSuggestionSignals();
    holder.startersSettled = signals.startersSettled;
    holder.continuityReady = signals.continuityReady;
  });

  flushSync();
  cleanup();

  return holder;
};

const loadQuery = (stub: ZeroQueryStub) => {
  mocks.zeroQueries[stub].complete = false;
  mocks.zeroQueries[stub].loading = true;
};

beforeEach(() => {
  mocks.queryOptions.mockClear();
  for (const query of Object.values(mocks.zeroQueries)) {
    query.complete = true;
    query.loading = false;
    query.error = undefined;
  }

  mocks.recentActivity.data = undefined;
  mocks.recentActivity.isPending = false;
  mocks.repositories.data = undefined;
  mocks.repositories.isPending = false;
});

test("readies both sections once every suggestion query is complete", () => {
  expect(readReadiness()).toEqual({ startersSettled: true, continuityReady: true });
});

test("bounds all eight suggestion query bindings to a two-minute Zero TTL", () => {
  readReadiness();

  expect(mocks.queryOptions).toHaveBeenCalledTimes(8);
  expect(mocks.queryOptions.mock.calls.every(([options]) => options.ttl === "2m")).toBe(true);
});

test("does not block either section while favourites load", () => {
  loadQuery("favourites");

  expect(readReadiness()).toEqual({ startersSettled: true, continuityReady: true });
});

test("does not block starters while continuity loads", () => {
  loadQuery("unfinished");

  expect(readReadiness()).toEqual({ startersSettled: true, continuityReady: false });
});

test("does not reveal continuity after a failed query", () => {
  mocks.zeroQueries.unfinished.error = new Error("continuity unavailable");

  expect(readReadiness()).toEqual({ startersSettled: true, continuityReady: false });
});

test("stays unsettled while circles load", () => {
  loadQuery("circles");

  expect(readReadiness()).toEqual({ startersSettled: false, continuityReady: true });
});

test("stays unsettled while workspace integrations load", () => {
  loadQuery("workspaceIntegrations");

  expect(readReadiness().startersSettled).toBe(false);
});

test("treats an errored recent searches query as settled", () => {
  loadQuery("searches");
  mocks.zeroQueries.searches.error = new Error("searches unavailable");

  expect(readReadiness().startersSettled).toBe(true);
});
