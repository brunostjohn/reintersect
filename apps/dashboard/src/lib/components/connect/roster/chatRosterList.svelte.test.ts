import type { ChatRosterPeer } from "./types.ts";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useChatRosterList } from "./chatRosterList.svelte";

vi.mock("@reintersect/zero", () => ({
  getConnectRosterPageQuery: (args: unknown) => ({ name: "connect.rosterPage", args }),
  queries: {
    connect: { rosterMember: (args: unknown) => ({ name: "connect.rosterMember", args }) },
  },
}));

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

const FIRST_PAGE = { limit: 50, start: null, dir: "forward" } as const;

const loadedRun = (count: number, proven: boolean) => ({
  loadedRows: Array.from({ length: count }, (_, index) => ({ id: `row-${index}` })),
  provenStart: proven,
  provenEnd: proven,
});

const cleanups: Array<() => void> = [];

const mountList = (peer: ChatRosterPeer = PEER) => {
  const holder: { list?: ReturnType<typeof useChatRosterList> } = {};

  cleanups.push(
    $effect.root(() => {
      holder.list = useChatRosterList(() => ({ teamId: "team-1", peer }));
    }),
  );
  flushSync();

  if (holder.list === undefined) throw new Error("the roster list did not mount");

  return holder.list;
};

const searchFor = (list: ReturnType<typeof useChatRosterList>, value: string) => {
  list.searchValue = value;
  vi.advanceTimersByTime(200);
  flushSync();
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
  it("pages the peer's roster through the canonical page builder", () => {
    const list = mountList();

    expect(list.getPageQuery(FIRST_PAGE).query).toEqual({
      name: "connect.rosterPage",
      args: {
        teamId: "team-1",
        peerId: PEER.id,
        search: undefined,
        dir: "forward",
        limit: 50,
        start: null,
      },
    });
    expect(
      list.getPageQuery({
        limit: 25,
        start: { id: "row-9", displayName: "Grace" },
        dir: "backward",
      }).query,
    ).toMatchObject({
      args: { dir: "backward", limit: 25, start: { id: "row-9", displayName: "Grace" } },
    });
  });

  it("resolves single rows through the same filter", () => {
    const list = mountList();

    searchFor(list, "gra");

    expect(list.getSingleQuery({ id: "row-9" }).query).toEqual({
      name: "connect.rosterMember",
      args: { teamId: "team-1", peerId: PEER.id, search: "gra", id: "row-9" },
    });
  });

  it("debounces the filter into the query and resets the list once it settles", () => {
    const list = mountList();
    const before = list.listContextParams;

    list.searchValue = "  zz ";
    flushSync();

    expect(list.filtering).toBe(true);
    expect(list.search).toBe("");
    expect(list.listContextParams).toEqual(before);

    vi.advanceTimersByTime(200);
    flushSync();

    expect(list.search).toBe("zz");
    expect(list.listContextParams).toEqual({ ...before, search: "zz" });
    expect(list.getPageQuery(FIRST_PAGE).query).toMatchObject({ args: { search: "zz" } });
  });

  it("sizes the skeleton to the roster and shows none while searching or empty", () => {
    expect(mountList().skeletonRows).toBe(4);
    expect(mountList({ ...PEER, rosterCount: 2 }).skeletonRows).toBe(2);
    expect(mountList({ ...PEER, rosterCount: 0 }).skeletonRows).toBe(0);

    const list = mountList();

    searchFor(list, "ada");

    expect(list.skeletonRows).toBe(0);
  });

  it("announces the roster size, a filtered count once both edges are proven, and nothing otherwise", () => {
    const list = mountList();

    expect(list.total(undefined)).toBeUndefined();
    expect(list.total(loadedRun(3, false))).toBe(PEER.rosterCount);
    expect(list.total(loadedRun(20, false))).toBe(20);

    searchFor(list, "person");

    expect(list.total(loadedRun(3, false))).toBeUndefined();
    expect(list.total(loadedRun(3, true))).toBe(3);
  });

  it("starts the list over on retry", () => {
    const list = mountList();
    const { retryEpoch } = list.listContextParams;

    list.retry();
    flushSync();

    expect(list.listContextParams.retryEpoch).toBe(retryEpoch + 1);
  });
});
