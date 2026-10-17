import type { GetQueryReturnType, ListDir } from "./props";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createScroller, installResizeObserver } from "#__test__/listHarness.svelte";
import { type Row, rowAt, type StartRow, sourceOf } from "#__test__/rowSource";
import {
  activePrefetchKeys,
  activeQueryKeys,
  type MockQueryMarker,
  pageKey,
  pageMarker,
  refetchedQueryKeys,
  zeroQueryMock,
} from "#__test__/zeroQueryMock.svelte";
import {
  ERROR_LATCH_RETRY_MS,
  LIVE_DEFER_FORCE_MS,
  LIVE_DEFER_RETRY_MS,
  Pagers,
} from "./pagers.svelte";
import { RowRun } from "./run.svelte";

vi.mock("@reintersect/zero-svelte", () => import("#__test__/zeroQueryMock.svelte"));

interface VirtPageDetail {
  role: string;
  dir: string;
  start: unknown;
  limit: number;
  generation: number;
  targetFirstIndex: number;
}

const PAGE_SIZE = 20;
const VIEWPORT_HEIGHT = 600;
const ROW_HEIGHT = 100;
const PAGE_CONTENT_PX = PAGE_SIZE * ROW_HEIGHT;
const NEAR_EDGE = 100;
const FAR_FROM_EDGE = 100_000;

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

const serveFrom = (source: ReturnType<typeof sourceOf>) => {
  zeroQueryMock.autoServe = (marker: MockQueryMarker) =>
    source.page({
      dir: marker.dir === "forward" ? "forward" : "backward",
      limit: marker.limit,
      start: marker.start as StartRow | null,
    });
};

const liveKey = () => pageKey("page", { dir: "backward", limit: PAGE_SIZE, start: null });

const forwardLiveKey = () => pageKey("page", { dir: "forward", limit: PAGE_SIZE, start: null });

const mountPagers = (
  listDir: ListDir = "backward",
  initialAnchor?: "start" | "end",
  holdLiveRows = false,
) => {
  const scroller = createScroller();
  const state = $state({
    distanceToStart: null as number | null,
    distanceToEnd: null as number | null,
    hiddenBeyondEnd: 0,
    pageContentPx: PAGE_CONTENT_PX,
    pageEstimatePx: PAGE_CONTENT_PX,
    lookaheadViewports: undefined as number | undefined,
    scrolling: false,
    targetPending: false,
    travelDirection: null as "start" | "end" | null,
    bracketKey: null as string | null,
  });
  const anchoredApplies: Array<{ provenStartBefore: boolean; provenStartAfter: boolean }> = [];
  const tailApplies: Array<{ provenEndBefore: boolean; provenEndAfter: boolean }> = [];
  const emitted: VirtPageDetail[] = [];
  scroller.element.addEventListener("virt:page", (event) => {
    if (event instanceof CustomEvent) emitted.push(event.detail as VirtPageDetail);
  });
  const holder: { run: RowRun<Row> | null; pagers: Pagers<Row, StartRow> | null } = {
    run: null,
    pagers: null,
  };
  const dispose = $effect.root(() => {
    const run = new RowRun<Row>({ keyOf: (row) => row.id });
    holder.run = run;
    holder.pagers = new Pagers<Row, StartRow>({
      run,
      keyOf: (row) => row.id,
      toStartRow: (row) => ({ id: row.id, createdAt: row.createdAt }),
      getPageQuery: () => (page) => ({
        query: pageMarker("page", page) as unknown as GetQueryReturnType<Row>,
        options: { ttl: "1m" },
      }),
      listDir: () => listDir,
      initialAnchor: () => initialAnchor,
      pageSize: () => PAGE_SIZE,
      getScrollElement: () => scroller.element,
      distanceToEdgePx: (edge) => (edge === "start" ? state.distanceToStart : state.distanceToEnd),
      hiddenBeyond: (edge) => (edge === "end" ? state.hiddenBeyondEnd : 0),
      viewportHeight: () => VIEWPORT_HEIGHT,
      lookaheadViewports: () => state.lookaheadViewports,
      pageContentPx: () => state.pageContentPx,
      pageEstimatePx: () => state.pageEstimatePx,
      isScrolling: () => state.scrolling,
      anchoredMutate: (mutate) => {
        const provenStartBefore = holder.run?.provenStart ?? false;
        mutate();
        anchoredApplies.push({
          provenStartBefore,
          provenStartAfter: holder.run?.provenStart ?? false,
        });
      },
      tailMutate: (mutate) => {
        const provenEndBefore = holder.run?.provenEnd ?? false;
        mutate();
        tailApplies.push({
          provenEndBefore,
          provenEndAfter: holder.run?.provenEnd ?? false,
        });
      },
      targetPending: () => state.targetPending,
      travelDirection: () => state.travelDirection,
      bracketOriginKey: () => state.bracketKey,
      shouldHoldLiveRow: holdLiveRows ? (current) => current === undefined : undefined,
    });
  });
  flushSync();
  const run = holder.run as RowRun<Row>;
  const pagers = holder.pagers as Pagers<Row, StartRow>;
  return { scroller, state, anchoredApplies, tailApplies, emitted, run, pagers, dispose };
};

const ids = (rows: readonly Row[]) => rows.map((row) => row.id);

describe("live pager", () => {
  test("seeds the run from the entry window and leaves the far edge unproven", async () => {
    const source = sourceOf(50);
    serveFrom(source);
    const mounted = mountPagers();
    await settle();

    expect(ids(mounted.run.rows).slice(0, 3)).toEqual(["r49", "r48", "r47"]);
    expect(mounted.run.length).toBe(PAGE_SIZE);
    expect(mounted.run.provenStart).toBe(true);
    expect(mounted.run.provenEnd).toBe(false);
    expect(mounted.emitted.filter((event) => event.role === "live")).toHaveLength(1);
    mounted.dispose();
  });

  test("a short entry window proves both edges and an empty one completes empty", async () => {
    const source = sourceOf(5);
    serveFrom(source);
    const short = mountPagers();
    await settle();

    expect(short.run.length).toBe(5);
    expect(short.pagers.complete).toBe(true);
    short.dispose();

    zeroQueryMock.reset();
    serveFrom(sourceOf(0));
    const empty = mountPagers();
    await settle();

    expect(empty.run.length).toBe(0);
    expect(empty.pagers.complete).toBe(true);
    empty.dispose();
  });

  test("splices fresh head arrivals through the anchored mutate while parked", async () => {
    const source = sourceOf(50);
    serveFrom(source);
    const mounted = mountPagers();
    await settle();

    mounted.scroller.element.scrollTop = 500;
    source.rows.push(rowAt(50), rowAt(51));
    zeroQueryMock.complete(
      liveKey(),
      source.page({ dir: "backward", limit: PAGE_SIZE, start: null }),
    );
    await settle();

    expect(ids(mounted.run.rows).slice(0, 3)).toEqual(["r51", "r50", "r49"]);
    expect(mounted.anchoredApplies.length).toBeGreaterThan(0);
    expect(mounted.run.length).toBe(PAGE_SIZE + 2);

    const before = mounted.run.rows;
    zeroQueryMock.complete(
      liveKey(),
      source.page({ dir: "backward", limit: PAGE_SIZE, start: null }),
    );
    await settle();

    expect(mounted.run.rows).toBe(before);
    mounted.dispose();
  });

  test("applies head arrivals without anchoring when parked at the very top", async () => {
    const source = sourceOf(50);
    serveFrom(source);
    const mounted = mountPagers();
    await settle();

    mounted.scroller.element.scrollTop = 0;
    source.rows.push(rowAt(50));
    zeroQueryMock.complete(
      liveKey(),
      source.page({ dir: "backward", limit: PAGE_SIZE, start: null }),
    );
    await settle();

    expect(ids(mounted.run.rows)[0]).toBe("r50");
    expect(mounted.anchoredApplies).toHaveLength(0);
    mounted.dispose();
  });

  test("defers reshaping splices while scrolling and forces them past the cap", async () => {
    vi.useFakeTimers();
    const source = sourceOf(50);
    serveFrom(source);
    const mounted = mountPagers();
    await settle();

    mounted.scroller.element.scrollTop = 500;
    mounted.state.scrolling = true;
    source.rows.push(rowAt(50));
    zeroQueryMock.complete(
      liveKey(),
      source.page({ dir: "backward", limit: PAGE_SIZE, start: null }),
    );
    await settle();

    expect(mounted.run.hasKey("r50")).toBe(false);

    await vi.advanceTimersByTimeAsync(LIVE_DEFER_RETRY_MS + 10);
    await settle();

    expect(mounted.run.hasKey("r50")).toBe(false);

    await vi.advanceTimersByTimeAsync(LIVE_DEFER_FORCE_MS);
    await settle();

    expect(mounted.run.hasKey("r50")).toBe(true);
    mounted.dispose();
  });

  test("splices interior arrivals that re-enter the window below the head", async () => {
    const source = sourceOf(50);
    serveFrom(source);
    const mounted = mountPagers();
    await settle();

    mounted.scroller.element.scrollTop = 500;
    const interior = source.rows.splice(48, 1)[0] as Row;
    zeroQueryMock.complete(
      liveKey(),
      source.page({ dir: "backward", limit: PAGE_SIZE, start: null }),
    );
    await settle();

    expect(mounted.run.hasKey("r48")).toBe(false);

    source.rows.splice(48, 0, interior);
    zeroQueryMock.complete(
      liveKey(),
      source.page({ dir: "backward", limit: PAGE_SIZE, start: null }),
    );
    await settle();

    expect(mounted.run.hasKey("r48")).toBe(true);
    expect(ids(mounted.run.rows).slice(0, 4)).toEqual(["r49", "r48", "r47", "r46"]);
    mounted.dispose();
  });

  test("a fully emptied dataset completes empty instead of wedging on a skeleton", async () => {
    const source = sourceOf(30);
    serveFrom(source);
    const mounted = mountPagers();
    mounted.state.distanceToEnd = NEAR_EDGE;
    await settle();

    expect(mounted.pagers.complete).toBe(true);
    expect(mounted.run.length).toBe(30);

    source.rows.length = 0;
    zeroQueryMock.complete(
      liveKey(),
      source.page({ dir: "backward", limit: PAGE_SIZE, start: null }),
    );
    await settle();

    expect(mounted.run.length).toBe(0);
    expect(mounted.pagers.complete).toBe(true);
    mounted.dispose();
  });

  test("releases an error latch after the retry cooldown", async () => {
    vi.useFakeTimers();
    const source = sourceOf(60);
    serveFrom(source);
    const mounted = mountPagers();
    await settle();

    const edgeRow = mounted.run.rows.at(-1) as Row;
    const failingKey = pageKey("page", {
      dir: "backward",
      limit: PAGE_SIZE,
      start: { id: edgeRow.id, createdAt: edgeRow.createdAt },
    });
    zeroQueryMock.fail(failingKey);
    mounted.state.distanceToEnd = NEAR_EDGE;
    await settle();

    expect(mounted.run.length).toBe(PAGE_SIZE);

    zeroQueryMock.unfail(failingKey);
    await vi.advanceTimersByTimeAsync(ERROR_LATCH_RETRY_MS + 50);
    await settle();

    expect(mounted.run.length).toBe(60);
    expect(mounted.pagers.complete).toBe(true);
    mounted.dispose();
  });

  test("retries a failed live query and seeds the run it left empty", async () => {
    vi.useFakeTimers();
    const source = sourceOf(60);
    serveFrom(source);
    zeroQueryMock.fail(liveKey());
    const mounted = mountPagers();
    await settle();

    expect(mounted.run.length).toBe(0);
    expect(mounted.pagers.error).toBeDefined();

    zeroQueryMock.unfail(liveKey());
    await vi.advanceTimersByTimeAsync(ERROR_LATCH_RETRY_MS + 50);
    await settle();

    expect(refetchedQueryKeys()).toContain(liveKey());
    expect(mounted.run.length).toBe(PAGE_SIZE);
    expect(mounted.pagers.error).toBeUndefined();
    mounted.dispose();
  });

  test("routes an end-anchored live shrink through the tail mutate", async () => {
    const source = sourceOf(15);
    serveFrom(source);
    const mounted = mountPagers("forward", "end");
    await settle();

    expect(mounted.run.length).toBe(15);
    expect(mounted.run.provenEnd).toBe(true);
    expect(mounted.tailApplies).toHaveLength(0);

    source.rows.splice(14, 1);
    zeroQueryMock.complete(
      liveKey(),
      source.page({ dir: "backward", limit: PAGE_SIZE, start: null }),
    );
    await settle();

    expect(mounted.run.hasKey("r14")).toBe(false);
    expect(mounted.run.length).toBe(14);
    expect(mounted.tailApplies).toHaveLength(1);
    mounted.dispose();
  });

  test("drops the oldest row of a one-page end-anchored list when it leaves the live window", async () => {
    const source = sourceOf(4);
    serveFrom(source);
    const mounted = mountPagers("forward", "end");
    await settle();

    expect(ids(mounted.run.rows)).toEqual(["r0", "r1", "r2", "r3"]);

    source.rows.splice(0, 1);
    zeroQueryMock.complete(
      liveKey(),
      source.page({ dir: "backward", limit: PAGE_SIZE, start: null }),
    );
    await settle();

    expect(ids(mounted.run.rows)).toEqual(["r1", "r2", "r3"]);
    expect(mounted.tailApplies).toHaveLength(1);
    mounted.dispose();
  });

  test("takes its rows back from the run when asked to reclaim them", async () => {
    const source = sourceOf(4);
    serveFrom(source);
    const mounted = mountPagers("forward", "end");
    await settle();

    const live = mounted.run.rows[1] as Row;
    mounted.run.absorb(new Map([["r1", { ...live }]]));

    expect(mounted.run.rows[1]).not.toBe(live);

    mounted.pagers.reclaimRows();
    await settle();

    expect(mounted.run.rows[1]).toBe(live);
    mounted.dispose();
  });

  test("drops the far row of a one-page start-anchored list when it leaves the live window", async () => {
    const source = sourceOf(4);
    serveFrom(source);
    const mounted = mountPagers();
    await settle();

    expect(ids(mounted.run.rows)).toEqual(["r3", "r2", "r1", "r0"]);

    source.rows.splice(0, 1);
    zeroQueryMock.complete(
      liveKey(),
      source.page({ dir: "backward", limit: PAGE_SIZE, start: null }),
    );
    await settle();

    expect(ids(mounted.run.rows)).toEqual(["r3", "r2", "r1"]);
    mounted.dispose();
  });

  test("reseeds the run when the live window no longer overlaps", async () => {
    const source = sourceOf(50);
    serveFrom(source);
    const mounted = mountPagers();
    await settle();

    const arrivals = Array.from({ length: PAGE_SIZE + 5 }, (_, index) => rowAt(50 + index));
    source.rows.push(...arrivals);
    zeroQueryMock.complete(
      liveKey(),
      source.page({ dir: "backward", limit: PAGE_SIZE, start: null }),
    );
    await settle();

    expect(ids(mounted.run.rows)[0]).toBe("r74");
    expect(mounted.run.length).toBe(PAGE_SIZE);
    expect(mounted.run.provenStart).toBe(true);
    mounted.dispose();
  });

  test("holds structural live changes away from the head until they are applied", async () => {
    const source = sourceOf(50);
    serveFrom(source);
    const mounted = mountPagers("backward", undefined, true);
    await settle();

    mounted.state.distanceToStart = FAR_FROM_EDGE;
    const moved = source.rows.shift() as Row;
    source.rows.push(moved);
    zeroQueryMock.complete(
      liveKey(),
      source.page({ dir: "backward", limit: PAGE_SIZE, start: null }),
    );
    await settle();

    expect(mounted.pagers.hasPendingStructuralChanges).toBe(true);
    expect(mounted.pagers.pendingStructuralKeys).toEqual(["r0"]);
    expect(ids(mounted.run.rows)[0]).toBe("r49");

    mounted.state.distanceToEnd = NEAR_EDGE;
    await settle();

    expect(mounted.run.hasKey("r29")).toBe(true);
    expect(mounted.pagers.hasPendingStructuralChanges).toBe(true);

    mounted.pagers.applyPendingStructuralChanges();

    expect(mounted.pagers.hasPendingStructuralChanges).toBe(false);
    expect(mounted.pagers.pendingStructuralKeys).toEqual([]);
    expect(ids(mounted.run.rows)[0]).toBe("r0");
    mounted.dispose();
  });

  test("applies held head arrivals automatically when the reader reaches the head", async () => {
    const source = sourceOf(50);
    serveFrom(source);
    const mounted = mountPagers("backward", undefined, true);
    await settle();

    mounted.state.distanceToStart = FAR_FROM_EDGE;
    source.rows.push(rowAt(50), rowAt(51));
    zeroQueryMock.complete(
      liveKey(),
      source.page({ dir: "backward", limit: PAGE_SIZE, start: null }),
    );
    await settle();

    expect(mounted.pagers.pendingStructuralKeys).toEqual(["r51", "r50"]);
    expect(ids(mounted.run.rows)[0]).toBe("r49");

    mounted.state.distanceToStart = 0;
    await settle();

    expect(mounted.pagers.hasPendingStructuralChanges).toBe(false);
    expect(ids(mounted.run.rows)[0]).toBe("r51");
    mounted.dispose();
  });
});

describe("away pager", () => {
  test("pages toward the tail while the viewport stays near the edge and proves the end on a short page", async () => {
    const source = sourceOf(45);
    serveFrom(source);
    const mounted = mountPagers();
    await settle();

    expect(mounted.run.length).toBe(PAGE_SIZE);

    mounted.state.distanceToEnd = NEAR_EDGE;
    await settle();

    expect(mounted.run.length).toBe(45);
    expect(mounted.run.provenEnd).toBe(true);
    expect(mounted.pagers.complete).toBe(true);

    const away = mounted.emitted.filter((event) => event.role === "away");
    expect(away).toHaveLength(2);
    expect(away[0]?.dir).toBe("backward");
    expect(away[0]?.targetFirstIndex).toBe(PAGE_SIZE);
    expect(away[1]?.targetFirstIndex).toBe(PAGE_SIZE * 2);
    mounted.dispose();
  });

  test("stays idle while the viewport is far from the edge", async () => {
    const source = sourceOf(100);
    serveFrom(source);
    const mounted = mountPagers();
    await settle();

    mounted.state.distanceToEnd = FAR_FROM_EDGE;
    await settle();

    expect(mounted.run.length).toBe(PAGE_SIZE);
    expect(mounted.emitted.filter((event) => event.role === "away")).toHaveLength(0);
    mounted.dispose();
  });

  test("warms the neighbouring page while the edge sits idle", async () => {
    const source = sourceOf(60);
    serveFrom(source);
    const mounted = mountPagers();
    await settle();

    const edgeRow = mounted.run.rows.at(-1) as Row;
    const neighbourKey = pageKey("page", {
      dir: "backward",
      limit: PAGE_SIZE,
      start: { id: edgeRow.id, createdAt: edgeRow.createdAt },
    });

    expect(activeQueryKeys()).not.toContain(neighbourKey);
    expect(activePrefetchKeys()).toContain(neighbourKey);
    mounted.dispose();
  });

  test("warms both neighbours of a bracket until the reader commits to a direction", async () => {
    const source = sourceOf(60);
    serveFrom(source);
    const mounted = mountPagers("forward");
    await settle();

    const middle = rowAt(30);
    mounted.run.reset([middle]);
    await settle();

    expect(activePrefetchKeys()).toHaveLength(2);

    mounted.state.travelDirection = "end";
    flushSync();

    const startNeighbour = pageKey("page", {
      dir: "backward",
      limit: PAGE_SIZE,
      start: { id: middle.id, createdAt: middle.createdAt },
    });

    expect(activePrefetchKeys()).not.toContain(startNeighbour);
    expect(activePrefetchKeys()).toHaveLength(1);
    mounted.dispose();
  });

  test("warms the far neighbour while the live head query is still settling", async () => {
    const source = sourceOf(60);
    serveFrom(source);
    const mounted = mountPagers("forward");
    await settle();

    const middle = rowAt(30);
    mounted.run.reset([middle]);
    await settle();

    const servePage = zeroQueryMock.autoServe as (marker: MockQueryMarker) => unknown;
    zeroQueryMock.autoServe = (marker) =>
      marker.key === forwardLiveKey() ? undefined : servePage(marker);
    flushSync();

    const startNeighbour = pageKey("page", {
      dir: "backward",
      limit: PAGE_SIZE,
      start: { id: middle.id, createdAt: middle.createdAt },
    });

    expect(activePrefetchKeys()).not.toContain(startNeighbour);
    expect(activePrefetchKeys()).toHaveLength(1);
    mounted.dispose();
  });

  test("stops warming a neighbour once its edge is armed", async () => {
    const source = sourceOf(60);
    serveFrom(source);
    const mounted = mountPagers();
    await settle();

    zeroQueryMock.autoServe = null;
    mounted.state.distanceToEnd = NEAR_EDGE;
    flushSync();

    const armedKey = activeQueryKeys().find((key) => key !== liveKey());

    expect(armedKey).toBeDefined();
    expect(activePrefetchKeys()).not.toContain(armedKey);
    mounted.dispose();
  });

  test("arms a page ahead of the edge the reader is heading for", async () => {
    const source = sourceOf(60);
    serveFrom(source);
    const mounted = mountPagers();
    await settle();

    const beyondViewportRule = 5000;
    mounted.state.pageContentPx = 40_000;
    mounted.state.pageEstimatePx = 40_000;
    mounted.state.distanceToEnd = beyondViewportRule;
    mounted.state.travelDirection = "end";
    await settle();

    expect(mounted.run.length).toBeGreaterThan(PAGE_SIZE);
    mounted.dispose();
  });

  test("arms a parked edge from further away when the list asks for more viewports", async () => {
    const source = sourceOf(60);
    serveFrom(source);
    const mounted = mountPagers();
    await settle();

    const beyondDefaultRunway = 3000;
    mounted.state.pageContentPx = 40_000;
    mounted.state.pageEstimatePx = 40_000;
    mounted.state.distanceToEnd = beyondDefaultRunway;
    await settle();

    expect(mounted.run.length).toBe(PAGE_SIZE);

    mounted.state.lookaheadViewports = 6;
    await settle();

    expect(mounted.run.length).toBeGreaterThan(PAGE_SIZE);
    mounted.dispose();
  });

  test("does not chase a distant edge the reader has not turned towards", async () => {
    const source = sourceOf(60);
    serveFrom(source);
    const mounted = mountPagers();
    await settle();

    const beyondViewportRule = 5000;
    mounted.state.pageContentPx = 40_000;
    mounted.state.distanceToEnd = beyondViewportRule;
    await settle();

    expect(mounted.run.length).toBe(PAGE_SIZE);

    mounted.state.travelDirection = "start";
    await settle();

    expect(mounted.run.length).toBe(PAGE_SIZE);
    mounted.dispose();
  });

  test("holds an armed edge until its page lands", async () => {
    const source = sourceOf(60);
    serveFrom(source);
    const mounted = mountPagers();
    await settle();

    zeroQueryMock.autoServe = null;
    mounted.state.distanceToEnd = NEAR_EDGE;
    flushSync();
    const armedKey = activeQueryKeys().find((key) => key !== liveKey());

    expect(armedKey).toBeDefined();

    mounted.state.distanceToEnd = FAR_FROM_EDGE;
    flushSync();

    expect(activeQueryKeys()).toContain(armedKey);
    mounted.dispose();
  });

  test("keeps the edge indicator quiet while the reader is far from the edge", async () => {
    const source = sourceOf(60);
    serveFrom(source);
    const mounted = mountPagers();
    await settle();

    zeroQueryMock.autoServe = null;
    mounted.state.distanceToEnd = NEAR_EDGE;
    flushSync();

    expect(mounted.pagers.edgeLoading("end")).toBe(true);

    mounted.state.distanceToEnd = VIEWPORT_HEIGHT * 3;
    flushSync();

    expect(mounted.pagers.edgeLoading("end")).toBe(false);
    mounted.dispose();
  });

  test("holds an edge, indicator up, while a page of hidden rows lies past its last visible row", async () => {
    const source = sourceOf(60);
    serveFrom(source);
    const mounted = mountPagers();
    await settle();

    zeroQueryMock.autoServe = null;
    mounted.state.hiddenBeyondEnd = PAGE_SIZE;
    mounted.state.distanceToEnd = NEAR_EDGE;
    flushSync();

    expect(activeQueryKeys().filter((key) => key !== liveKey())).toEqual([]);
    expect(mounted.emitted.filter(({ role }) => role !== "live")).toEqual([]);
    expect(mounted.pagers.edgeLoading("end")).toBe(true);

    mounted.state.hiddenBeyondEnd = PAGE_SIZE - 1;
    flushSync();

    expect(activeQueryKeys().filter((key) => key !== liveKey())).toHaveLength(1);
    expect(mounted.emitted.filter(({ role }) => role === "away")).toHaveLength(1);
    expect(mounted.pagers.edgeLoading("end")).toBe(true);
    mounted.dispose();
  });

  test("settles after a permalink bracket instead of eating the thread", async () => {
    const source = sourceOf(200);
    serveFrom(source);
    const mounted = mountPagers("forward");
    await settle();

    const middle = rowAt(100);
    mounted.state.bracketKey = middle.id;
    mounted.run.reset([middle]);
    mounted.state.distanceToStart = NEAR_EDGE;
    mounted.state.distanceToEnd = NEAR_EDGE;
    await settle();

    const afterBracket = mounted.run.length;

    expect(afterBracket).toBeGreaterThan(1);

    mounted.state.pageContentPx = 40_000;
    mounted.state.distanceToStart = 5000;
    mounted.state.distanceToEnd = 5000;
    await settle();
    await settle();

    expect(mounted.run.length).toBe(afterBracket);
    mounted.dispose();
  });

  test("reports continuous edge loading until the edge proves", async () => {
    const source = sourceOf(30);
    serveFrom(source);
    const mounted = mountPagers();
    await settle();

    expect(mounted.pagers.edgeLoading("end")).toBe(false);

    zeroQueryMock.autoServe = null;
    mounted.state.distanceToEnd = NEAR_EDGE;
    flushSync();

    expect(mounted.pagers.edgeLoading("end")).toBe(true);
    expect(mounted.pagers.edgeLoading("start")).toBe(false);

    const edgeRow = mounted.run.rows.at(-1) as Row;
    const start = { id: edgeRow.id, createdAt: edgeRow.createdAt };
    zeroQueryMock.complete(
      pageKey("page", { dir: "backward", limit: PAGE_SIZE, start }),
      source.page({ dir: "backward", limit: PAGE_SIZE, start }),
    );
    flushSync();

    expect(mounted.pagers.edgeLoading("end")).toBe(true);

    await settle();

    expect(mounted.run.provenEnd).toBe(true);
    expect(mounted.pagers.edgeLoading("end")).toBe(false);
    mounted.dispose();
  });

  test("latches errored args until the edge moves", async () => {
    const source = sourceOf(60);
    serveFrom(source);
    const mounted = mountPagers();
    await settle();

    const edgeRow = mounted.run.rows.at(-1) as Row;
    const failingKey = pageKey("page", {
      dir: "backward",
      limit: PAGE_SIZE,
      start: { id: edgeRow.id, createdAt: edgeRow.createdAt },
    });
    zeroQueryMock.fail(failingKey);
    mounted.state.distanceToEnd = NEAR_EDGE;
    await settle();

    expect(mounted.run.length).toBe(PAGE_SIZE);
    expect(mounted.pagers.error).toBeDefined();
    expect(activeQueryKeys()).not.toContain(failingKey);
    mounted.dispose();
  });

  test("scopes the error latch to the full cursor, not just the edge row id", async () => {
    const source = sourceOf(60);
    serveFrom(source);
    const mounted = mountPagers();
    await settle();

    const edgeRow = mounted.run.rows.at(-1) as Row;
    const failingKey = pageKey("page", {
      dir: "backward",
      limit: PAGE_SIZE,
      start: { id: edgeRow.id, createdAt: edgeRow.createdAt },
    });
    zeroQueryMock.fail(failingKey);
    mounted.state.distanceToEnd = NEAR_EDGE;
    await settle();

    expect(activeQueryKeys()).not.toContain(failingKey);

    zeroQueryMock.autoServe = null;
    const shifted = { ...edgeRow, createdAt: edgeRow.createdAt + 1 };
    mounted.run.swap([...mounted.run.rows.slice(0, -1), shifted]);
    await settle();

    const shiftedKey = pageKey("page", {
      dir: "backward",
      limit: PAGE_SIZE,
      start: { id: shifted.id, createdAt: shifted.createdAt },
    });
    expect(activeQueryKeys()).toContain(shiftedKey);
    mounted.dispose();
  });
});

describe("away pager linger", () => {
  test("stays mounted at the proven end of a forward list and appends tail arrivals", async () => {
    const source = sourceOf(25);
    serveFrom(source);
    const mounted = mountPagers("forward");
    await settle();

    expect(ids(mounted.run.rows).slice(0, 3)).toEqual(["r0", "r1", "r2"]);
    expect(mounted.run.provenStart).toBe(true);
    expect(mounted.run.provenEnd).toBe(false);

    mounted.state.distanceToEnd = NEAR_EDGE;
    await settle();

    expect(mounted.run.length).toBe(25);
    expect(mounted.run.provenEnd).toBe(true);

    const edgeRow = mounted.run.rows.at(-1) as Row;
    const lingerKey = pageKey("page", {
      dir: "forward",
      limit: PAGE_SIZE,
      start: { id: edgeRow.id, createdAt: edgeRow.createdAt },
    });
    expect(activeQueryKeys()).toContain(lingerKey);

    source.rows.push(rowAt(25), rowAt(26));
    zeroQueryMock.complete(
      lingerKey,
      source.page({
        dir: "forward",
        limit: PAGE_SIZE,
        start: { id: edgeRow.id, createdAt: edgeRow.createdAt },
      }),
    );
    await settle();

    expect(ids(mounted.run.rows).slice(-2)).toEqual(["r25", "r26"]);
    expect(mounted.run.provenEnd).toBe(true);
    expect(mounted.pagers.edgeLoading("end")).toBe(false);
    mounted.dispose();
  });

  test("unmounts the lingering query when the viewport leaves the tail", async () => {
    const source = sourceOf(25);
    serveFrom(source);
    const mounted = mountPagers("forward");
    await settle();

    mounted.state.distanceToEnd = NEAR_EDGE;
    await settle();

    expect(mounted.run.provenEnd).toBe(true);
    expect(activeQueryKeys()).toHaveLength(2);

    mounted.state.distanceToEnd = FAR_FROM_EDGE;
    await settle();

    expect(activeQueryKeys()).toEqual([forwardLiveKey()]);
    mounted.dispose();
  });

  test("a backward list leaves the away pager unmounted once the tail is proven", async () => {
    const source = sourceOf(30);
    serveFrom(source);
    const mounted = mountPagers();
    await settle();

    mounted.state.distanceToEnd = NEAR_EDGE;
    await settle();

    expect(mounted.run.provenEnd).toBe(true);
    expect(mounted.run.length).toBe(30);
    expect(activeQueryKeys()).toEqual([liveKey()]);
    mounted.dispose();
  });
});

describe("bracket pagers", () => {
  test("fills half-limit brackets around a reset island and proves entry on live overlap", async () => {
    const source = sourceOf(60);
    serveFrom(source);
    const mounted = mountPagers();
    await settle();

    const target = rowAt(30);
    mounted.state.bracketKey = target.id;
    mounted.run.reset([target]);
    mounted.state.distanceToStart = NEAR_EDGE;
    mounted.state.distanceToEnd = NEAR_EDGE;
    await settle();

    expect(mounted.run.hasKey("r29")).toBe(true);
    expect(mounted.run.hasKey("r31")).toBe(true);

    const away = mounted.emitted.filter((event) => event.role === "away").at(0);
    const toward = mounted.emitted.filter((event) => event.role === "toward").at(0);
    expect(away?.limit).toBe(Math.floor(PAGE_SIZE / 2) + 1);
    expect(toward?.limit).toBe(Math.floor(PAGE_SIZE / 2));

    const spinUpTo = async (rounds: number) => {
      for (const _ of Array.from({ length: rounds }).keys()) {
        await settle();
        if (mounted.run.provenStart) return;
      }
    };
    await spinUpTo(8);

    expect(mounted.run.provenStart).toBe(true);
    expect(mounted.run.hasKey("r59")).toBe(true);
    mounted.dispose();
  });

  test("proves the start inside the same anchored mutate as the final prepend", async () => {
    const source = sourceOf(40);
    serveFrom(source);
    const mounted = mountPagers("forward");
    await settle();

    const target = rowAt(30);
    mounted.state.bracketKey = target.id;
    mounted.run.reset([target]);
    mounted.state.distanceToStart = NEAR_EDGE;
    mounted.state.distanceToEnd = FAR_FROM_EDGE;
    for (const _ of Array.from({ length: 8 }).keys()) {
      await settle();
      if (mounted.run.provenStart) break;
    }

    expect(mounted.run.provenStart).toBe(true);
    expect(mounted.run.hasKey("r0")).toBe(true);
    const proving = mounted.anchoredApplies.find(
      (apply) => !apply.provenStartBefore && apply.provenStartAfter,
    );
    expect(proving).toBeDefined();
    mounted.dispose();
  });

  test("routes a bare zero-row prove through the anchored mutate", async () => {
    const source = sourceOf(40);
    serveFrom(source);
    const mounted = mountPagers("forward");
    await settle();

    const oldest = rowAt(0);
    mounted.state.bracketKey = oldest.id;
    mounted.run.reset([oldest]);
    mounted.state.distanceToStart = NEAR_EDGE;
    mounted.state.distanceToEnd = FAR_FROM_EDGE;
    for (const _ of Array.from({ length: 8 }).keys()) {
      await settle();
      if (mounted.run.provenStart) break;
    }

    expect(mounted.run.provenStart).toBe(true);
    const proving = mounted.anchoredApplies.find(
      (apply) => !apply.provenStartBefore && apply.provenStartAfter,
    );
    expect(proving).toBeDefined();
    mounted.dispose();
  });

  test("routes an end prove through the tail mutate and plain appends around it", async () => {
    const source = sourceOf(50);
    serveFrom(source);
    const mounted = mountPagers("forward");
    await settle();

    mounted.state.distanceToStart = FAR_FROM_EDGE;
    mounted.state.distanceToEnd = NEAR_EDGE;
    for (const _ of Array.from({ length: 8 }).keys()) {
      await settle();
      if (mounted.run.provenEnd) break;
    }

    expect(mounted.run.provenEnd).toBe(true);
    expect(mounted.run.length).toBe(50);
    expect(mounted.tailApplies).toHaveLength(1);
    expect(mounted.tailApplies[0]).toEqual({ provenEndBefore: false, provenEndAfter: true });
    mounted.dispose();
  });

  test("holds live seeding while a target is pending", async () => {
    const source = sourceOf(50);
    serveFrom(source);
    const mounted = mountPagers();
    mounted.state.targetPending = true;
    await settle();

    expect(mounted.run.length).toBe(0);

    mounted.state.targetPending = false;
    zeroQueryMock.complete(
      liveKey(),
      source.page({ dir: "backward", limit: PAGE_SIZE, start: null }),
    );
    await settle();

    expect(mounted.run.length).toBe(PAGE_SIZE);
    mounted.dispose();
  });
});
