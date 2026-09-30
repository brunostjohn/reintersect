import { getInitialAppConversationPageQuery, queries } from "@reintersect/zero";
import { flushSync } from "svelte";
import { beforeEach, expect, test, vi } from "vitest";
import { useAppConversationPrefetch } from "./useAppConversationPrefetch.svelte";

const mocks = vi.hoisted(() => ({
  read: vi.fn(),
  prefetch: vi.fn((_options: () => { queries: unknown; ttl?: unknown }) => ({})),
}));

vi.mock("$lib/components/zero", () => ({ useZeroQuery: mocks.read }));
vi.mock("@reintersect/zero-svelte", () => ({ usePrefetch: mocks.prefetch }));

beforeEach(() => vi.clearAllMocks());

test("waits for current stream metadata before warming the first page and preserves scope", () => {
  const streams = $state({
    current: [{ id: "stream-off", subscriptions: { subscribed: false } }, { id: "stream-unknown" }],
    complete: false,
    stale: false,
  });
  mocks.read.mockReturnValue(streams);
  const dispose = $effect.root(() => {
    useAppConversationPrefetch(() => ({ target: { teamId: "team-1" } }));
  });
  const pageOptions = () => mocks.prefetch.mock.calls[0]?.[0]();

  try {
    flushSync();
    expect(mocks.read.mock.calls[0]?.[0]()).toEqual(
      queries.appStreams.forCircle({ teamId: "team-1" }),
    );
    expect(pageOptions()).toEqual({ queries: undefined, ttl: "2m" });

    streams.complete = true;
    flushSync();
    expect(pageOptions()).toEqual({
      queries: getInitialAppConversationPageQuery({
        teamId: "team-1",
        excludedStreamIds: ["stream-off"],
      }),
      ttl: "2m",
    });

    streams.stale = true;
    flushSync();
    expect(pageOptions()).toEqual({ queries: undefined, ttl: "2m" });
  } finally {
    dispose();
  }
});
