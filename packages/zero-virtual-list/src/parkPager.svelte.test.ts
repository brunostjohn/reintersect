import type { GetQueryReturnType, ListDir } from "./props";
import type { RunEdge } from "./run.svelte";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createScroller, installResizeObserver } from "#__test__/listHarness.svelte";
import { type Row, rowAt, type Source, type StartRow, sourceOf } from "#__test__/rowSource";
import {
  activeQueryKeys,
  type MockQueryMarker,
  pageKey,
  pageMarker,
  zeroQueryMock,
} from "#__test__/zeroQueryMock.svelte";
import { ERROR_LATCH_RETRY_MS } from "./pagers.svelte";
import { ParkPager, type VisibleRange } from "./parkPager.svelte";
import { RowRun } from "./run.svelte";

vi.mock("@reintersect/zero-svelte", () => import("#__test__/zeroQueryMock.svelte"));

interface VirtParkDetail {
  dir: string;
  start: unknown;
  anchorKey: string | null;
  limit: number;
  generation: number;
}

const PAGE_SIZE = 20;

beforeEach(() => {
  installResizeObserver();
  document.body.innerHTML = "";
  zeroQueryMock.reset();
});

afterEach(() => {
  vi.useRealTimers();
});

const settle = async () => {
  for (const _ of Array.from({ length: 10 }).keys()) {
    flushSync();
    await Promise.resolve();
  }

  flushSync();
};

const serveFrom = (source: Source) => {
  zeroQueryMock.autoServe = (marker: MockQueryMarker) =>
    source.page({
      dir: marker.dir === "forward" ? "forward" : "backward",
      limit: marker.limit,
      start: marker.start as StartRow | null,
    });
};

const startOf = (row: Row) => ({ id: row.id, createdAt: row.createdAt });

const parkKeyAt = (dir: "forward" | "backward", start: StartRow | null) =>
  pageKey("page", { dir, limit: PAGE_SIZE, start });

const mountPark = (listDir: ListDir = "backward", entryEdge: RunEdge = "start") => {
  const scroller = createScroller();
  const state = $state({
    calm: true,
    targetPending: false,
    range: null as VisibleRange | null,
  });
  const parkApplies: Array<() => void> = [];
  const emittedPark: VirtParkDetail[] = [];
  const emittedPage: unknown[] = [];
  scroller.element.addEventListener("virt:park", (event) => {
    if (event instanceof CustomEvent) emittedPark.push(event.detail as VirtParkDetail);
  });
  scroller.element.addEventListener("virt:page", (event) => {
    if (event instanceof CustomEvent) emittedPage.push(event.detail);
  });
  const holder: { run: RowRun<Row> | null } = { run: null };
  const dispose = $effect.root(() => {
    const run = new RowRun<Row>({ keyOf: (row) => row.id });
    holder.run = run;
    new ParkPager<Row, StartRow>({
      run,
      keyOf: (row) => row.id,
      toStartRow: startOf,
      getPageQuery: () => (page) => ({
        query: pageMarker("page", page) as unknown as GetQueryReturnType<Row>,
        options: { ttl: "1m" },
      }),
      listDir: () => listDir,
      entryEdge,
      pageSize: () => PAGE_SIZE,
      calm: () => state.calm,
      targetPending: () => state.targetPending,
      visibleRange: () => state.range,
      getScrollElement: () => scroller.element,
      parkMutate: (mutate) => {
        parkApplies.push(mutate);
        mutate();
      },
    });
  });
  flushSync();
  const run = holder.run as RowRun<Row>;
  return { scroller, state, parkApplies, emittedPark, emittedPage, run, dispose };
};

const ids = (rows: readonly Row[]) => rows.map((row) => row.id);

const backwardRun = (source: Source) => [...source.rows].reverse();

describe("park pager arming", () => {
  test("arms a window anchored a quarter-page above the parked viewport", async () => {
    const source = sourceOf(60);
    serveFrom(source);
    const mounted = mountPark();
    mounted.run.seed(backwardRun(source), "start");
    mounted.state.range = { startIndex: 30, endIndex: 35 };
    await settle();

    expect(activeQueryKeys()).toEqual([parkKeyAt("backward", startOf(rowAt(35)))]);
    expect(mounted.emittedPark).toHaveLength(1);
    expect(mounted.emittedPark[0]?.anchorKey).toBe("r35");
    expect(mounted.emittedPage).toHaveLength(0);
    mounted.dispose();
  });

  test("disarms inside the proven live slice but stays armed while unproven", async () => {
    const source = sourceOf(60);
    serveFrom(source);
    const proven = mountPark();
    proven.run.seed(backwardRun(source), "start");
    proven.state.range = { startIndex: 2, endIndex: 8 };
    await settle();

    expect(activeQueryKeys()).toEqual([]);
    proven.dispose();

    zeroQueryMock.reset();
    serveFrom(source);
    const unproven = mountPark();
    unproven.run.seed(backwardRun(source), "end");
    unproven.state.range = { startIndex: 2, endIndex: 8 };
    await settle();

    expect(activeQueryKeys()).toHaveLength(1);
    unproven.dispose();
  });

  test("disarms while a target landing is pending and re-arms after", async () => {
    const source = sourceOf(60);
    serveFrom(source);
    const mounted = mountPark();
    mounted.run.seed(backwardRun(source), "start");
    mounted.state.range = { startIndex: 30, endIndex: 35 };
    await settle();

    expect(activeQueryKeys()).toHaveLength(1);

    mounted.state.targetPending = true;
    await settle();

    expect(activeQueryKeys()).toEqual([]);

    mounted.state.targetPending = false;
    await settle();

    expect(activeQueryKeys()).toHaveLength(1);
    mounted.dispose();
  });

  test("holds args across prepends without re-arming", async () => {
    const source = sourceOf(60);
    serveFrom(source);
    const mounted = mountPark();
    mounted.run.seed(backwardRun(source), "start");
    mounted.state.range = { startIndex: 30, endIndex: 35 };
    await settle();

    const armedKey = parkKeyAt("backward", startOf(rowAt(35)));

    expect(activeQueryKeys()).toEqual([armedKey]);

    mounted.run.prepend([rowAt(62), rowAt(61), rowAt(60)]);
    mounted.state.range = { startIndex: 33, endIndex: 38 };
    await settle();

    expect(activeQueryKeys()).toEqual([armedKey]);
    expect(mounted.emittedPark).toHaveLength(1);
    mounted.dispose();
  });

  test("re-arms on coverage violation only once scroll is calm", async () => {
    const source = sourceOf(60);
    serveFrom(source);
    const mounted = mountPark();
    mounted.run.seed(backwardRun(source), "start");
    mounted.state.range = { startIndex: 30, endIndex: 35 };
    await settle();

    const armedKey = parkKeyAt("backward", startOf(rowAt(35)));
    mounted.state.calm = false;
    mounted.state.range = { startIndex: 50, endIndex: 55 };
    await settle();

    expect(activeQueryKeys()).toEqual([armedKey]);

    mounted.state.calm = true;
    await settle();

    expect(activeQueryKeys()).toEqual([parkKeyAt("backward", startOf(rowAt(15)))]);
    expect(mounted.emittedPark).toHaveLength(2);
    expect(mounted.emittedPark[1]?.generation).toBe(2);
    mounted.dispose();
  });

  test("re-arms when the held anchor row was deleted", async () => {
    const source = sourceOf(60);
    serveFrom(source);
    const mounted = mountPark();
    mounted.run.seed(backwardRun(source), "start");
    mounted.state.range = { startIndex: 30, endIndex: 35 };
    await settle();

    mounted.run.removeKeys(new Set(["r35"]));
    await settle();

    expect(activeQueryKeys()).toEqual([parkKeyAt("backward", startOf(rowAt(34)))]);
    mounted.dispose();
  });
});

describe("park pager geometry", () => {
  test("covers an end-entry forward list from a forward anchor", async () => {
    const source = sourceOf(60);
    serveFrom(source);
    const mounted = mountPark("forward", "end");
    mounted.run.seed([...source.rows], "end");
    mounted.state.range = { startIndex: 45, endIndex: 50 };
    await settle();

    expect(activeQueryKeys()).toEqual([]);

    mounted.state.range = { startIndex: 10, endIndex: 15 };
    await settle();

    expect(activeQueryKeys()).toEqual([parkKeyAt("forward", startOf(rowAt(4)))]);
    mounted.dispose();
  });

  test("uses a null cursor only at a proven run start", async () => {
    const source = sourceOf(60);
    serveFrom(source);
    const mounted = mountPark("forward", "end");
    mounted.run.seed([...source.rows], "end");
    mounted.run.proveStart();
    mounted.state.range = { startIndex: 2, endIndex: 8 };
    await settle();

    expect(activeQueryKeys()).toEqual([parkKeyAt("forward", null)]);
    mounted.dispose();
  });
});

describe("park pager applies", () => {
  test("absorbs identity-fresh covered rows without the park mutate", async () => {
    const source = sourceOf(60);
    serveFrom(source);
    const mounted = mountPark();
    mounted.run.seed(backwardRun(source), "start");
    mounted.state.range = { startIndex: 30, endIndex: 35 };
    await settle();

    const armedKey = parkKeyAt("backward", startOf(rowAt(35)));
    const before = mounted.run.rows[25] as Row;
    const cloned = source
      .page({ dir: "backward", limit: PAGE_SIZE, start: startOf(rowAt(35)) })
      .map((row) => ({ ...row, kind: "absorbed" }));
    zeroQueryMock.complete(armedKey, cloned);
    await settle();

    const after = mounted.run.rows[25] as Row;
    expect(after).not.toBe(before);
    expect(after.kind).toBe("absorbed");
    expect(mounted.parkApplies).toHaveLength(0);
    expect(ids(mounted.run.rows)).toEqual(ids(backwardRun(source)));
    mounted.dispose();
  });

  test("inserts remote arrivals into a parked forward list without navigation", async () => {
    const source = sourceOf(60);
    serveFrom(source);
    const mounted = mountPark("forward");
    mounted.run.seed(source.rows, "start");
    mounted.run.proveEnd();
    mounted.state.range = { startIndex: 30, endIndex: 35 };
    await settle();
    const incoming = { ...rowAt(30), id: "remote-reply", createdAt: 30.5 };
    const window = [...source.rows.slice(25, 31), incoming, ...source.rows.slice(31, 44)];

    zeroQueryMock.complete(parkKeyAt("forward", startOf(rowAt(24))), window);
    await settle();

    expect(ids(mounted.run.rows).slice(30, 33)).toEqual(["r30", "remote-reply", "r31"]);
    expect(mounted.parkApplies).toHaveLength(1);
    expect(mounted.emittedPage).toEqual([]);
    mounted.dispose();
  });

  test("splices covered deletions through the park mutate", async () => {
    const source = sourceOf(60);
    serveFrom(source);
    const mounted = mountPark();
    mounted.run.seed(backwardRun(source), "start");
    mounted.state.range = { startIndex: 30, endIndex: 35 };
    await settle();

    const armedKey = parkKeyAt("backward", startOf(rowAt(35)));
    source.rows.splice(20, 1);
    zeroQueryMock.complete(
      armedKey,
      source.page({ dir: "backward", limit: PAGE_SIZE, start: startOf(rowAt(35)) }),
    );
    await settle();

    expect(mounted.run.hasKey("r20")).toBe(false);
    expect(mounted.run.length).toBe(59);
    expect(mounted.parkApplies).toHaveLength(1);
    expect(mounted.emittedPage).toHaveLength(0);
    mounted.dispose();
  });

  test("defers applies until scroll calms", async () => {
    const source = sourceOf(60);
    serveFrom(source);
    const mounted = mountPark();
    mounted.run.seed(backwardRun(source), "start");
    mounted.state.range = { startIndex: 30, endIndex: 35 };
    await settle();

    const armedKey = parkKeyAt("backward", startOf(rowAt(35)));
    mounted.state.calm = false;
    source.rows.splice(20, 1);
    zeroQueryMock.complete(
      armedKey,
      source.page({ dir: "backward", limit: PAGE_SIZE, start: startOf(rowAt(35)) }),
    );
    await settle();

    expect(mounted.run.hasKey("r20")).toBe(true);

    mounted.state.calm = true;
    await settle();

    expect(mounted.run.hasKey("r20")).toBe(false);
    mounted.dispose();
  });

  test("mass-deletes a covered tail from a short window", async () => {
    const source = sourceOf(60);
    serveFrom(source);
    const mounted = mountPark();
    mounted.run.seed(backwardRun(source), "start");
    mounted.state.range = { startIndex: 30, endIndex: 35 };
    await settle();

    const armedKey = parkKeyAt("backward", startOf(rowAt(35)));
    source.rows.splice(0, 30);
    zeroQueryMock.complete(
      armedKey,
      source.page({ dir: "backward", limit: PAGE_SIZE, start: startOf(rowAt(35)) }),
    );
    await settle();

    expect(ids(mounted.run.rows).at(-1)).toBe("r30");
    expect(mounted.run.length).toBe(30);
    expect(mounted.parkApplies).toHaveLength(1);
    mounted.dispose();
  });
});

describe("park pager error latch", () => {
  test("latches errored args privately and retries after the cooldown", async () => {
    vi.useFakeTimers();
    const source = sourceOf(60);
    serveFrom(source);
    const failingKey = parkKeyAt("backward", startOf(rowAt(35)));
    zeroQueryMock.fail(failingKey);
    const mounted = mountPark();
    mounted.run.seed(backwardRun(source), "start");
    mounted.state.range = { startIndex: 30, endIndex: 35 };
    await settle();

    expect(activeQueryKeys()).toEqual([]);

    zeroQueryMock.unfail(failingKey);
    await vi.advanceTimersByTimeAsync(ERROR_LATCH_RETRY_MS + 50);
    await settle();

    expect(activeQueryKeys()).toEqual([failingKey]);
    mounted.dispose();
  });
});
