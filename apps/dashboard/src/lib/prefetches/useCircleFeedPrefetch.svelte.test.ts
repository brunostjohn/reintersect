import { beforeEach, expect, test, vi } from "vitest";
import { useZeroQuery } from "$lib/components/zero";
import { useCircleFeedPrefetch } from "./useCircleFeedPrefetch.svelte";

const mocks = vi.hoisted(() => ({
  circleFeedQuery: vi.fn((args: { afterActivityId?: string; teamId: string }) => ({
    kind: "circleFeed",
    ...args,
  })),
  memberQuery: vi.fn((args: { teamSlug: string }) => ({ kind: "meMember", ...args })),
  nextMemberRow: undefined as unknown,
  pageSize: 25,
  prefetchBaseline: vi.fn(() => "activity-entry"),
  prefetchOptions: [] as Array<() => { queries: unknown; ttl?: unknown }>,
}));

vi.mock("@reintersect/zero", () => ({
  getInitialCircleFeedQuery: mocks.circleFeedQuery,
  queries: { circles: { meMember: mocks.memberQuery } },
}));

vi.mock("@reintersect/zero-svelte", () => ({
  usePrefetch: (getOptions: () => { queries: unknown; ttl?: unknown }) => {
    mocks.prefetchOptions.push(getOptions);
    return {};
  },
}));

vi.mock("$lib/components/zero", () => ({
  useZeroQuery: vi.fn((getQuery: () => unknown) => ({
    get current() {
      getQuery();
      return mocks.nextMemberRow;
    },
  })),
}));

vi.mock("$lib/stores/circleActivityVisit.svelte", () => ({
  useCircleActivityVisitContext: () => ({ prefetchBaseline: mocks.prefetchBaseline }),
}));

vi.mock("$lib/stores/circleFeedPageSize", () => ({
  useCircleFeedPageSize: () => mocks.pageSize,
}));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.nextMemberRow = undefined;
  mocks.pageSize = 25;
  mocks.prefetchOptions.length = 0;
});

test("warms membership before the target circle row resolves", () => {
  useCircleFeedPrefetch({
    getTarget: () => ({ circleSlug: "all-hands" }),
    ttl: "1m",
  });

  expect(mocks.prefetchOptions[0]?.()).toEqual({ queries: undefined, ttl: "1m" });
  expect(mocks.memberQuery).toHaveBeenCalledWith({ teamSlug: "all-hands" });
  expect(useZeroQuery).toHaveBeenCalledWith(expect.any(Function), { ttl: "1m" });
});

test.each([15, 25])(
  "warms the canonical %i-row feed from the active visit baseline",
  (pageSize) => {
    mocks.pageSize = pageSize;
    mocks.nextMemberRow = {
      lastSeenActivityId: "activity-persisted",
      teamId: "team-9",
    };

    useCircleFeedPrefetch({
      getTarget: () => ({ circleSlug: "all-hands", teamId: "team-9" }),
      ttl: "1m",
    });

    const feedPrefetch = mocks.prefetchOptions[0]?.();

    expect(mocks.prefetchBaseline).toHaveBeenCalledWith({
      circleSlug: "all-hands",
      persistedActivityId: "activity-persisted",
      teamId: "team-9",
    });
    expect(feedPrefetch).toEqual({
      queries: {
        afterActivityId: "activity-entry",
        kind: "circleFeed",
        limit: pageSize,
        teamId: "team-9",
      },
      ttl: "1m",
    });
  },
);
