import type { ChatRosterMember, ChatRosterPeer } from "./types.ts";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useChatRosterList } from "./chatRosterList.svelte";

const fake = vi.hoisted(() => ({
  query: undefined as unknown,
  getter: undefined as (() => unknown) | undefined,
}));

vi.mock("@reintersect/zero", () => ({
  CONNECT_ROSTER_LIMIT_MAX: 120,
  queries: { connect: { roster: (args: unknown) => ({ args }) } },
}));

vi.mock("$lib/components/zero", () => ({
  useZeroQuery: (getter: () => unknown) => {
    fake.getter = getter;

    return fake.query;
  },
}));

class FakeRosterQuery {
  current = $state<ReadonlyArray<ChatRosterMember>>([]);
  complete = $state(false);
  error = $state<unknown>(undefined);
  stale = false;
  refetch = vi.fn();
}

const PEER: ChatRosterPeer = {
  id: "peer-discord",
  provider: "discord",
  displayName: "Acme",
  channelName: "general",
  rosterCount: 14,
  syncedAt: Date.UTC(2026, 9, 1),
  frozenAt: null,
  live: true,
};

const members = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    id: `row-${index}`,
    externalUserId: `U${index}`,
    displayName: `Person ${index}`,
    avatarUrl: null,
    actorId: null,
  }));

const queryArgs = () => (fake.getter?.() as { readonly args: unknown } | undefined)?.args;

const cleanups: Array<() => void> = [];

const mountList = (peer: ChatRosterPeer = PEER) => {
  const query = new FakeRosterQuery();
  const holder: { list?: ReturnType<typeof useChatRosterList> } = {};

  fake.query = query;
  cleanups.push(
    $effect.root(() => {
      holder.list = useChatRosterList(() => ({ teamId: "team-1", peer }));
    }),
  );
  flushSync();

  if (holder.list === undefined) throw new Error("the roster list did not mount");

  return { list: holder.list, query };
};

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => {
    cleanup();
  });
  vi.useRealTimers();
});

describe("useChatRosterList", () => {
  it("shows skeleton rows sized to the roster, then the rows once they land", () => {
    const { list, query } = mountList();

    expect(queryArgs()).toEqual({
      teamId: "team-1",
      peerId: PEER.id,
      search: undefined,
      limit: 50,
    });
    expect(list.state).toEqual({ kind: "loading", rows: 4 });

    query.current = members(3);
    query.complete = true;
    flushSync();

    expect(list.state).toEqual({ kind: "rows" });
    expect(list.rows).toHaveLength(3);
  });

  it("renders nothing while an empty roster loads and says so once it is complete", () => {
    const { list, query } = mountList({ ...PEER, rosterCount: 0 });

    expect(list.state).toEqual({ kind: "pending" });

    query.complete = true;
    flushSync();

    expect(list.state).toEqual({ kind: "empty" });
  });

  it("grows the limit only after a full page lands", () => {
    const { list, query } = mountList();

    list.loadMore();
    flushSync();

    expect(queryArgs()).toMatchObject({ limit: 50 });

    query.current = members(50);
    query.complete = true;
    flushSync();
    list.loadMore();
    flushSync();

    expect(queryArgs()).toMatchObject({ limit: 100 });

    list.loadMore();
    flushSync();

    expect(queryArgs()).toMatchObject({ limit: 100 });
  });

  it("stops paging at the most rows the roster query allows", () => {
    const { list, query } = mountList();

    query.current = members(50);
    query.complete = true;
    flushSync();
    list.loadMore();
    flushSync();
    query.current = members(100);
    flushSync();
    list.loadMore();
    flushSync();

    expect(queryArgs()).toMatchObject({ limit: 120 });

    query.current = members(120);
    flushSync();
    list.loadMore();
    flushSync();

    expect(queryArgs()).toMatchObject({ limit: 120 });
  });

  it("debounces the filter, starts paging over and reports no match", () => {
    const { list, query } = mountList();

    query.current = members(50);
    query.complete = true;
    flushSync();
    list.loadMore();
    list.searchValue = "  zz ";
    flushSync();

    expect(list.filtering).toBe(true);
    expect(queryArgs()).toMatchObject({ search: undefined, limit: 100 });

    vi.advanceTimersByTime(200);
    flushSync();

    expect(queryArgs()).toMatchObject({ search: "zz", limit: 50 });

    query.current = [];
    flushSync();

    expect(list.state).toEqual({ kind: "noMatch", search: "zz" });
  });

  it("announces the roster size, the filtered count once known, and nothing otherwise", () => {
    const { list, query } = mountList();

    query.current = members(3);
    query.complete = true;
    flushSync();

    expect(list.total).toBe(PEER.rosterCount);

    query.complete = false;
    list.searchValue = "person";
    vi.advanceTimersByTime(200);
    flushSync();

    expect(list.total).toBeUndefined();

    query.complete = true;
    flushSync();

    expect(list.total).toBe(3);
  });

  it("reports a failed load and refetches on retry", () => {
    const { list, query } = mountList();

    query.error = { message: "dropped" };
    flushSync();

    expect(list.state).toEqual({ kind: "error" });
    expect(list.failed).toBe(true);

    list.retry();

    expect(query.refetch).toHaveBeenCalledOnce();
  });
});
