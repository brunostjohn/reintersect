import { beforeEach, expect, test, vi } from "vitest";
import { useCircleFeedPrefetch } from "./useCircleFeedPrefetch.svelte";

const mocks = vi.hoisted(() => ({
  circleFeedQuery: vi.fn((args: { teamId: string; limit: number }) => ({
    kind: "circleFeed",
    ...args,
  })),
  pageSize: 25,
  prefetchOptions: [] as Array<() => { queries: unknown; ttl?: unknown }>,
}));

vi.mock("@reintersect/zero", () => ({
  getInitialCircleFeedQuery: mocks.circleFeedQuery,
}));

vi.mock("@reintersect/zero-svelte", () => ({
  usePrefetch: (getOptions: () => { queries: unknown; ttl?: unknown }) => {
    mocks.prefetchOptions.push(getOptions);
    return {};
  },
}));

vi.mock("$lib/stores/circleFeedPageSize", () => ({
  useCircleFeedPageSize: () => mocks.pageSize,
}));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.pageSize = 25;
  mocks.prefetchOptions.length = 0;
});

test("does not preload without a target team ID", () => {
  useCircleFeedPrefetch({
    getTarget: () => ({ circleSlug: "all-hands" }),
    ttl: "1m",
  });

  expect(mocks.prefetchOptions[0]?.()).toEqual({ queries: undefined, ttl: "1m" });
  expect(mocks.circleFeedQuery).not.toHaveBeenCalled();
});

test.each([15, 25])("warms the canonical %i-row feed without membership data", (pageSize) => {
  mocks.pageSize = pageSize;
  useCircleFeedPrefetch({
    getTarget: () => ({ circleSlug: "all-hands", teamId: "team-9" }),
    ttl: "1m",
  });

  expect(mocks.prefetchOptions[0]?.()).toEqual({
    queries: { kind: "circleFeed", limit: pageSize, teamId: "team-9" },
    ttl: "1m",
  });
});
