import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useReintersectRosterList } from "./reintersectRosterList.svelte";
import { storyReintersectActors } from "./reintersectRosterStoryFixtures";

const fake = vi.hoisted(() => ({
  count: 14,
  complete: true,
  stale: false,
  error: undefined as unknown,
}));

vi.mock("@reintersect/zero", () => ({
  CONNECT_ROSTER_LIMIT_MAX: 1000,
  queries: {
    connect: {
      reintersectRoster: (args: unknown) => ({ name: "connect.reintersectRoster", args }),
      reintersectRosterPage: (args: unknown) => ({ name: "connect.reintersectRosterPage", args }),
      reintersectRosterMember: (args: unknown) => ({
        name: "connect.reintersectRosterMember",
        args,
      }),
    },
  },
}));

vi.mock("$lib/components/zero", () => ({
  useZeroQuery: () => ({
    get current() {
      return storyReintersectActors(fake.count);
    },
    get complete() {
      return fake.complete;
    },
    get stale() {
      return fake.stale;
    },
    get error() {
      return fake.error;
    },
  }),
}));

const PEER = { id: "peer-acme", displayName: "Acme" };
const FIRST_PAGE = { limit: 50, start: null, dir: "forward" } as const;
const cleanups: Array<() => void> = [];

const mountList = () => {
  const options = $state({ teamId: "team-1", peer: PEER });
  const holder: { list?: ReturnType<typeof useReintersectRosterList> } = {};
  cleanups.push(
    $effect.root(() => {
      holder.list = useReintersectRosterList(() => options);
    }),
  );
  flushSync();

  if (holder.list === undefined) throw new Error("the Reintersect roster list did not mount");

  return { list: holder.list, options };
};

const run = (count: number, proven = false) => ({
  loadedRows: storyReintersectActors(count),
  provenStart: proven,
  provenEnd: proven,
});

beforeEach(() => {
  vi.useFakeTimers();
  fake.count = 14;
  fake.complete = true;
  fake.stale = false;
  fake.error = undefined;
});

afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => {
    cleanup();
  });
  vi.useRealTimers();
});

describe("the Reintersect roster list", () => {
  it("uses the actor page/member queries with the same resource scope", () => {
    const { list } = mountList();

    expect(list.getPageQuery(FIRST_PAGE).query).toEqual({
      name: "connect.reintersectRosterPage",
      args: { teamId: "team-1", peerId: PEER.id, search: undefined, ...FIRST_PAGE },
    });
    expect(list.getSingleQuery({ id: "actor-7" }).query).toEqual({
      name: "connect.reintersectRosterMember",
      args: { teamId: "team-1", peerId: PEER.id, search: undefined, id: "actor-7" },
    });
    expect(
      list.getPageQuery({
        limit: 25,
        start: { id: "actor-7", displayName: "Ada" },
        dir: "backward",
      }).query,
    ).toMatchObject({
      args: { dir: "backward", limit: 25, start: { id: "actor-7", displayName: "Ada" } },
    });
  });

  it("debounces trimmed search into both queries and the list reset context", () => {
    const { list } = mountList();
    const before = list.listContextParams;
    list.searchValue = "  ada ";
    flushSync();

    expect(list.listContextParams).toEqual(before);

    vi.advanceTimersByTime(200);
    flushSync();

    expect(list.search).toBe("ada");
    expect(list.listContextParams).toMatchObject({ search: "ada" });
    expect(list.getPageQuery(FIRST_PAGE).query).toMatchObject({ args: { search: "ada" } });
    expect(list.getSingleQuery({ id: "actor-7" }).query).toMatchObject({ args: { search: "ada" } });
    expect(list.total(run(2))).toBeUndefined();
    expect(list.total(run(2, true))).toBe(2);
  });

  it("resets pagination when either the circle or peer changes and on retry", () => {
    const { list, options } = mountList();
    const before = list.listContextParams;

    options.teamId = "team-2";
    options.peer = { id: "peer-northwind", displayName: "Northwind" };
    list.retry();
    flushSync();

    expect(list.listContextParams).toEqual({
      teamId: "team-2",
      peerId: "peer-northwind",
      search: undefined,
      retryEpoch: before.retryEpoch + 1,
    });
  });

  it("only advertises exact totals for complete uncapped queries or a fully proven run", () => {
    const { list } = mountList();

    expect(list.count).toEqual({ value: 14, capped: false });
    expect(list.total(run(8))).toBe(14);
    expect(list.total(run(15))).toBeUndefined();
    fake.count = 1000;

    expect(list.count).toEqual({ value: 999, capped: true });
    expect(list.total(run(50))).toBeUndefined();
    expect(list.total(run(1100, true))).toBe(1100);
    fake.complete = false;

    expect(list.count).toBeUndefined();
    expect(list.total(run(50))).toBeUndefined();
  });

  it("withholds stale and errored counts and supplies a bounded initial skeleton", () => {
    const { list } = mountList();
    fake.stale = true;

    expect(list.count).toBeUndefined();
    expect(list.skeletonRows).toBe(4);
    fake.stale = false;
    fake.error = new Error("query failed");

    expect(list.count).toBeUndefined();
    fake.error = undefined;
    fake.count = 2;

    expect(list.skeletonRows).toBe(2);
  });

  it("keeps actor IDs and the original nullable sort value in cursors", () => {
    const { list } = mountList();
    const [first] = storyReintersectActors(1);

    if (first === undefined) throw new Error("missing actor fixture");

    const actor = { ...first, displayName: null };

    expect(list.toStartRow(actor)).toEqual({ id: actor.id, displayName: null });
    expect(list.getRowKey(actor)).toBe(actor.id);
    expect(list.getPageQuery({ ...FIRST_PAGE, start: list.toStartRow(actor) }).query).toMatchObject(
      { args: { start: { id: actor.id, displayName: null } } },
    );
  });
});
