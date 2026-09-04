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
  useZeroQuery: (getQuery: () => { stub: ZeroQueryStub } | undefined) => {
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

const readSettled = () => {
  const holder = $state({ settled: false });
  const cleanup = $effect.root(() => {
    holder.settled = useSuggestionSignals().settled;
  });

  flushSync();
  cleanup();

  return holder.settled;
};

const loadQuery = (stub: ZeroQueryStub) => {
  mocks.zeroQueries[stub].complete = false;
  mocks.zeroQueries[stub].loading = true;
};

beforeEach(() => {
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

test("settles once every suggestion query is complete", () => {
  expect(readSettled()).toBe(true);
});

test("stays unsettled while favourites load", () => {
  loadQuery("favourites");

  expect(readSettled()).toBe(false);
});

test("stays unsettled while circles load", () => {
  loadQuery("circles");

  expect(readSettled()).toBe(false);
});

test("stays unsettled while workspace integrations load", () => {
  loadQuery("workspaceIntegrations");

  expect(readSettled()).toBe(false);
});

test("treats an errored recent searches query as settled", () => {
  loadQuery("searches");
  mocks.zeroQueries.searches.error = new Error("searches unavailable");

  expect(readSettled()).toBe(true);
});
