import { describe, expect, it, vi } from "vitest";
import { useStreamCardsPrefetch } from "./useStreamCardsPrefetch.svelte";

const mocks = vi.hoisted(() => ({
  prefetches: [] as Array<() => unknown>,
}));

vi.mock("@reintersect/zero", () => ({
  queries: { circleChat: { recentCards: (args: unknown) => ({ recentCards: args }) } },
}));

vi.mock("@reintersect/zero-svelte", () => ({
  usePrefetch: (options: () => unknown) => {
    mocks.prefetches.push(options);
  },
}));

const prefetchOf = (options: Parameters<typeof useStreamCardsPrefetch>[0]) => {
  mocks.prefetches.length = 0;
  const stop = $effect.root(() => {
    useStreamCardsPrefetch(options);
  });
  const [prefetch] = mocks.prefetches;
  const request = prefetch?.();

  stop();

  return { count: mocks.prefetches.length, request };
};

describe("useStreamCardsPrefetch", () => {
  it("preloads the circle's recent cards once, with the stream's TTL", () => {
    expect(prefetchOf(() => ({ teamId: "team-1", ttl: "2m" }))).toEqual({
      count: 1,
      request: { queries: { recentCards: { teamId: "team-1" } }, ttl: "2m" },
    });
  });

  it("preloads nothing without a circle", () => {
    expect(prefetchOf(() => ({ teamId: undefined, ttl: "2m" })).request).toEqual({
      queries: undefined,
      ttl: "2m",
    });
  });
});
