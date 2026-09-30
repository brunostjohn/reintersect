import { getConversationEventPageQuery, queries as registeredQueries } from "@reintersect/zero";
import { flushSync } from "svelte";
import { beforeEach, expect, test, vi } from "vitest";
import { usePostPrefetch } from "./usePostPrefetch.svelte";

const mocks = vi.hoisted(() => ({
  read: vi.fn(),
  prefetch: vi.fn((_options: () => { queries: unknown; ttl: unknown }) => ({})),
}));

vi.mock("$lib/hooks/useFeatureFlag.svelte", () => ({
  useFeatureFlag: () => ({ flagValue: false }),
}));

vi.mock("$lib/components/zero", () => ({ useZeroQuery: mocks.read }));
vi.mock("@reintersect/zero-svelte", () => ({ usePrefetch: mocks.prefetch }));

beforeEach(() => vi.clearAllMocks());

test("matches the destination query identities and warms windows from a cached target", () => {
  const state = $state({
    active: true,
    stale: false,
    row: undefined as { id: string; sortPath: string } | undefined,
  });
  mocks.read.mockReturnValue({
    get current() {
      return state.row;
    },
    get stale() {
      return state.stale;
    },
  });
  const dispose = $effect.root(() => {
    usePostPrefetch(() => ({
      active: state.active,
      replyId: "reply-1",
      teamId: "team-1",
      postId: "post-1",
      ttl: "2m",
    }));
  });
  flushSync();

  const options = () => mocks.prefetch.mock.calls.map(([getOptions]) => getOptions());
  const single = registeredQueries.events.conversationEventByRowKey({
    postId: "post-1",
    teamId: "team-1",
    rowKey: "reply-1",
  });
  expect(JSON.stringify(options()[3]?.queries)).toBe(JSON.stringify(single));
  expect(options()[3]?.queries).toHaveProperty(
    "query.queryName",
    "events.conversationEventByRowKey",
  );
  expect(mocks.read.mock.calls[1]?.[0]()).toEqual(single);
  expect(
    options()
      .slice(4, 6)
      .every(({ queries }) => queries === undefined),
  ).toBe(true);

  state.row = { id: "event-1", sortPath: "sort-1" };
  flushSync();
  const destinationWindows = [
    getConversationEventPageQuery({
      limit: 25,
      start: state.row,
      dir: "backward",
      postId: "post-1",
      teamId: "team-1",
    }),
    getConversationEventPageQuery({
      limit: 25,
      start: state.row,
      dir: "forward",
      postId: "post-1",
      teamId: "team-1",
    }),
  ];
  expect(
    options()
      .slice(4, 6)
      .map(({ queries }) => JSON.stringify(queries)),
  ).toEqual(destinationWindows.map((query) => JSON.stringify(query)));
  expect(options().every(({ ttl }) => ttl === "2m")).toBe(true);

  state.stale = true;
  flushSync();
  expect(
    options()
      .slice(4, 6)
      .every(({ queries }) => queries === undefined),
  ).toBe(true);
  state.stale = false;
  state.active = false;
  flushSync();
  expect(options().every(({ queries }) => queries === undefined)).toBe(true);
  state.active = true;
  flushSync();
  expect(
    options()
      .slice(0, 6)
      .every(({ queries }) => queries !== undefined),
  ).toBe(true);
  expect(options()[6]?.queries).toBeUndefined();
  state.row = undefined;
  flushSync();
  expect(
    options()
      .slice(4, 6)
      .every(({ queries }) => queries === undefined),
  ).toBe(true);
  dispose();
});
