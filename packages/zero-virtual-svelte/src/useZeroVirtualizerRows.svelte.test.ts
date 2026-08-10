import type { RowsQueryInputs } from "@reintersect/zero-virtual/core";
import { flushSync } from "svelte";
import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  ZeroVirtualizerRows,
  type ZeroVirtualizerRowsOptions,
} from "./useZeroVirtualizerRows.svelte";

interface Slot {
  queryGetter: () => unknown;
  optionsGetter: () => unknown;
  setData: (v: unknown) => void;
  setDetails: (v: { type: string }) => void;
  setStale: (v: boolean) => void;
}
const slots = vi.hoisted(() => [] as Slot[]);

vi.mock("@reintersect/zero-svelte", () => ({
  useZeroQuery: (queryGetter: () => unknown, optionsGetter: () => unknown) => {
    let data = $state.raw<unknown>(undefined);
    let details = $state.raw<{ type: string }>({ type: "unknown" });
    let stale = $state.raw(false);
    $effect.pre(() => {
      queryGetter();
      optionsGetter();
    });
    slots.push({
      queryGetter,
      optionsGetter,
      setData: (v) => {
        data = v;
      },
      setDetails: (v) => {
        details = v;
      },
      setStale: (v) => {
        stale = v;
      },
    });
    return {
      get current() {
        return data;
      },
      get details() {
        return details;
      },
      get stale() {
        return stale;
      },
    };
  },
}));

beforeEach(() => {
  slots.length = 0;
});

const slot = (index: number): Slot => {
  const value = slots[index];
  if (!value) throw new Error(`Expected useZeroQuery slot ${index}`);
  return value;
};

interface Row {
  id: string;
}
type StartRow = { id: string };
const toStartRow = (row: Row): StartRow => ({ id: row.id });

interface SetupOptions {
  inputs: () => RowsQueryInputs<StartRow>;
  pageOptions?: Record<string, unknown>;
  listContext?: () => unknown;
}

function setup({ inputs, pageOptions, listContext }: SetupOptions) {
  const getPageQuery = vi.fn((opts: unknown) => ({
    query: { kind: "page", opts } as unknown,
    ...(pageOptions ? { options: pageOptions } : {}),
  }));
  const getSingleQuery = vi.fn((opts: unknown) => ({
    query: { kind: "single", opts } as unknown,
  }));
  const holder: { rows?: ZeroVirtualizerRows<Row, StartRow> } = {};
  const cleanup = $effect.root(() => {
    holder.rows = new ZeroVirtualizerRows<Row, StartRow>({
      inputs,
      getPageQuery: () => getPageQuery as never,
      getSingleQuery: () => getSingleQuery as never,
      toStartRow: () => toStartRow,
      ...(listContext ? { listContext } : {}),
    });
  });
  flushSync();
  const { rows } = holder;
  if (!rows) throw new Error("Expected rows store");
  return { rows, getPageQuery, getSingleQuery, cleanup };
}

describe("cursor-tier stitching", () => {
  interface StitchSetup {
    anchor: () => RowsQueryInputs<StartRow>["anchor"];
    settled?: () => boolean;
    onRowsInvalidated?: ZeroVirtualizerRowsOptions<Row, StartRow>["onRowsInvalidated"];
  }

  function setupStitched({ anchor, settled, onRowsInvalidated }: StitchSetup) {
    const getPageQuery = vi.fn((opts: unknown) => ({ query: { kind: "page", opts } as unknown }));
    const getSingleQuery = vi.fn((opts: unknown) => ({
      query: { kind: "single", opts } as unknown,
    }));
    const getCursorPageQuery = vi.fn((opts: unknown) => ({
      query: { kind: "cursor", opts } as unknown,
    }));
    const holder: { rows?: ZeroVirtualizerRows<Row, StartRow> } = {};
    const cleanup = $effect.root(() => {
      holder.rows = new ZeroVirtualizerRows<Row, StartRow>({
        inputs: () => ({ pageSize: 4, anchor: anchor(), settled: settled?.() ?? false }),
        getPageQuery: () => getPageQuery as never,
        getSingleQuery: () => getSingleQuery as never,
        toStartRow: () => toStartRow,
        getCursorPageQuery: () => getCursorPageQuery as never,
        getRowKey: () => (row: Row) => row.id,
        ...(onRowsInvalidated ? { onRowsInvalidated } : {}),
      });
    });
    flushSync();
    const { rows } = holder;
    if (!rows) throw new Error("Expected rows store");

    return { rows, cleanup };
  }

  const forward = (index: number, id: string | undefined) =>
    ({
      index,
      kind: "forward",
      startRow: id === undefined ? undefined : { id },
    }) as RowsQueryInputs<StartRow>["anchor"];

  test("latched details backfill rows the previous window already rendered", () => {
    let anchorState = $state.raw(forward(0, undefined));
    const { rows, cleanup } = setupStitched({ anchor: () => anchorState });

    slot(1).setData([{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }]);
    slot(1).setDetails({ type: "complete" });
    flushSync();
    expect(rows.complete).toBe(true);
    expect(rows.rowAt(2)).toEqual({ id: "c" });

    anchorState = forward(2, "b");
    flushSync();
    slot(1).setStale(true);
    slot(3).setStale(true);
    flushSync();
    slot(3).setStale(false);
    slot(3).setData([{ id: "c" }, { id: "d" }, { id: "e" }, { id: "f" }]);
    slot(3).setDetails({ type: "complete" });
    flushSync();

    expect(rows.complete).toBe(true);
    expect(rows.rowAt(2)).toEqual({ id: "c" });
    expect(rows.rowAt(3)).toEqual({ id: "d" });
    expect(rows.rowAt(4)).toBeUndefined();
    expect(rows.snapshot.keyAt?.(4)).toBe("e");

    cleanup();
  });

  test("a stale heavy view contributes nothing to the detail map", () => {
    let anchorState = $state.raw(forward(0, undefined));
    const { rows, cleanup } = setupStitched({ anchor: () => anchorState });

    anchorState = forward(2, "b");
    flushSync();
    slot(1).setStale(true);
    slot(1).setData([{ id: "zombie" }]);
    slot(3).setData([{ id: "c" }, { id: "d" }]);
    slot(3).setDetails({ type: "complete" });
    flushSync();

    expect(rows.rowAt(2)).toBeUndefined();
    expect(rows.snapshot.keyAt?.(2)).toBe("c");

    cleanup();
  });

  test("a warm anchor materializes main and cursor slots with the exact next-window shape", () => {
    let warmState = $state.raw<RowsQueryInputs<StartRow>["anchor"] | null>(null);
    const getPageQuery = vi.fn((opts: unknown) => ({ query: { kind: "page", opts } as unknown }));
    const getCursorPageQuery = vi.fn((opts: unknown) => ({
      query: { kind: "cursor", opts } as unknown,
    }));
    const cleanup = $effect.root(() => {
      new ZeroVirtualizerRows<Row, StartRow>({
        inputs: () => ({
          pageSize: 4,
          anchor: forward(0, undefined),
          settled: false,
          warmAnchor: warmState,
        }),
        getPageQuery: () => getPageQuery as never,
        getSingleQuery: () => ((opts: unknown) => ({ query: { kind: "single", opts } })) as never,
        toStartRow: () => toStartRow,
        getCursorPageQuery: () => getCursorPageQuery as never,
        getRowKey: () => (row: Row) => row.id,
      });
    });
    flushSync();

    expect(slot(4).queryGetter()).toBeUndefined();
    expect(slot(5).queryGetter()).toBeUndefined();

    warmState = forward(5, "e");
    flushSync();
    expect(getPageQuery).toHaveBeenCalledWith({
      limit: 5,
      start: { id: "e" },
      dir: "forward",
      settled: false,
    });
    expect(slot(4).queryGetter()).toEqual({
      kind: "page",
      opts: { limit: 5, start: { id: "e" }, dir: "forward", settled: false },
    });
    expect(slot(5).queryGetter()).toEqual({
      kind: "cursor",
      opts: { limit: 5, start: { id: "e" }, dir: "forward", settled: false },
    });

    warmState = null;
    flushSync();
    expect(slot(4).queryGetter()).toBeUndefined();
    expect(slot(5).queryGetter()).toBeUndefined();

    cleanup();
  });

  test("cursor page drift invalidates removed and neighbour-shifted keys", () => {
    const onRowsInvalidated = vi.fn();
    const anchorState = $state.raw(forward(0, undefined));
    const { cleanup } = setupStitched({ anchor: () => anchorState, onRowsInvalidated });

    slot(3).setData([{ id: "c" }, { id: "d" }, { id: "e" }]);
    slot(3).setDetails({ type: "complete" });
    flushSync();
    expect(onRowsInvalidated).not.toHaveBeenCalled();

    slot(3).setData([{ id: "c" }, { id: "e" }]);
    flushSync();
    expect(onRowsInvalidated).toHaveBeenCalledWith(["c", "d", "e"]);

    slot(3).setData([{ id: "c" }, { id: "e" }, { id: "f" }]);
    flushSync();
    expect(onRowsInvalidated).toHaveBeenLastCalledWith(["e"]);
    cleanup();
  });

  test("a rebuilt cursor query resets the ledger instead of cross-page invalidating", () => {
    const onRowsInvalidated = vi.fn();
    let anchorState = $state.raw(forward(0, undefined));
    const { cleanup } = setupStitched({ anchor: () => anchorState, onRowsInvalidated });

    slot(3).setData([{ id: "c" }, { id: "d" }]);
    slot(3).setDetails({ type: "complete" });
    flushSync();

    anchorState = forward(2, "b");
    slot(3).setData(undefined);
    slot(3).setDetails({ type: "unknown" });
    flushSync();
    slot(3).setData([{ id: "x" }, { id: "y" }]);
    slot(3).setDetails({ type: "complete" });
    flushSync();
    expect(onRowsInvalidated).not.toHaveBeenCalled();

    slot(3).setData([{ id: "x" }]);
    flushSync();
    expect(onRowsInvalidated).toHaveBeenCalledWith(["x", "y"]);
    cleanup();
  });

  test("stitched identity survives unrelated input churn", () => {
    let anchorState = $state.raw(forward(2, "b"));
    let settledState = $state.raw(false);
    const { rows, cleanup } = setupStitched({
      anchor: () => anchorState,
      settled: () => settledState,
    });

    slot(1).setStale(true);
    slot(3).setData([{ id: "c" }, { id: "d" }]);
    slot(3).setDetails({ type: "complete" });
    flushSync();
    const first = rows.snapshot;
    expect(first.cursorAt?.(2)).toEqual({ id: "c" });

    settledState = true;
    flushSync();
    expect(rows.snapshot.rowAt).toBe(first.rowAt);

    cleanup();
  });
});

describe("ZeroVirtualizerRows (svelte staging over the core builders)", () => {
  test("forward anchor: main query is built (getters invoked) and rows assemble", () => {
    const inputs: RowsQueryInputs<StartRow> = {
      pageSize: 4,
      anchor: { index: 0, kind: "forward", startRow: undefined },
      settled: false,
    };
    const { rows, getPageQuery, cleanup } = setup({ inputs: () => inputs });

    expect(slots).toHaveLength(6);
    expect(slot(0).queryGetter()).toBeUndefined();
    expect(slot(3).queryGetter()).toBeUndefined();
    const main = slot(1).queryGetter() as { kind: string; opts: unknown };
    expect(main.kind).toBe("page");
    expect(getPageQuery).toHaveBeenCalledWith({
      limit: 5,
      start: null,
      dir: "forward",
      settled: false,
    });
    expect(slot(2).queryGetter()).toBeUndefined();

    slot(1).setData([{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }, { id: "e" }]);
    slot(1).setDetails({ type: "complete" });
    flushSync();
    expect(rows.rowsLength).toBe(4);
    expect(rows.complete).toBe(true);
    expect(rows.atStart).toBe(true);
    expect(rows.atEnd).toBe(false);
    expect(rows.rowAt(1)).toEqual({ id: "b" });
    cleanup();
  });

  test("permalink anchor: stages queries 2/3 on query 1 result", () => {
    const inputs: RowsQueryInputs<StartRow> = {
      pageSize: 4,
      anchor: { index: 1, kind: "permalink", id: "x" },
      settled: false,
    };
    const { rows, getSingleQuery, getPageQuery, cleanup } = setup({ inputs: () => inputs });

    const single = slot(0).queryGetter() as { kind: string };
    expect(single.kind).toBe("single");
    expect(getSingleQuery).toHaveBeenCalledWith({ id: "x", settled: false });
    expect(slot(1).queryGetter()).toBeUndefined();
    expect(slot(2).queryGetter()).toBeUndefined();

    slot(0).setData({ id: "x" });
    slot(0).setDetails({ type: "complete" });
    flushSync();
    expect(slot(1).queryGetter()).not.toBeUndefined();
    expect(slot(2).queryGetter()).not.toBeUndefined();
    expect(getPageQuery).toHaveBeenCalledWith({
      limit: 3,
      start: { id: "x" },
      dir: "backward",
      settled: false,
    });
    expect(getPageQuery).toHaveBeenCalledWith({
      limit: 2,
      start: { id: "x" },
      dir: "forward",
      settled: false,
    });

    slot(1).setData([{ id: "w" }]);
    slot(1).setDetails({ type: "complete" });
    slot(2).setData([{ id: "y" }]);
    slot(2).setDetails({ type: "complete" });
    flushSync();
    expect(rows.rowAt(1)).toEqual({ id: "x" });
    expect(rows.rowAt(0)).toEqual({ id: "w" });
    expect(rows.rowAt(2)).toEqual({ id: "y" });
    expect(rows.complete).toBe(true);
    expect(rows.firstRowIndex).toBe(0);
    cleanup();
  });

  test("permalink staging exposes no partial windows before both halves complete", () => {
    const inputs: RowsQueryInputs<StartRow> = {
      pageSize: 4,
      anchor: { index: 1, kind: "permalink", id: "x" },
      settled: false,
    };
    const { rows, cleanup } = setup({ inputs: () => inputs });

    slot(0).setData({ id: "x" });
    slot(0).setDetails({ type: "complete" });
    flushSync();
    expect(rows.rowsEmpty).toBe(true);
    expect(rows.rowsLength).toBe(0);

    slot(1).setData([{ id: "w" }]);
    slot(1).setDetails({ type: "complete" });
    slot(2).setData([{ id: "y" }]);
    flushSync();
    expect(rows.rowsEmpty).toBe(true);
    expect(rows.rowsLength).toBe(0);
    expect(rows.firstRowIndex).toBe(1);

    slot(2).setDetails({ type: "complete" });
    flushSync();
    expect(rows.rowsEmpty).toBe(false);
    expect(rows.rowsLength).toBe(3);
    expect(rows.firstRowIndex).toBe(0);
    cleanup();
  });

  test("enabled: false disables the slot; caller options are forwarded verbatim", () => {
    const inputs: RowsQueryInputs<StartRow> = {
      pageSize: 4,
      anchor: { index: 0, kind: "forward", startRow: undefined },
      settled: false,
    };
    const { cleanup } = setup({
      inputs: () => inputs,
      pageOptions: { enabled: false, ttl: "5m" },
    });

    expect(slot(1).queryGetter()).toBeUndefined();
    expect(slot(1).optionsGetter()).toEqual({ ttl: "5m" });
    cleanup();
  });

  test("an omitted options bag forwards no ttl of its own", () => {
    const inputs: RowsQueryInputs<StartRow> = {
      pageSize: 4,
      anchor: { index: 0, kind: "forward", startRow: undefined },
      settled: false,
    };
    const { cleanup } = setup({ inputs: () => inputs });

    expect(slot(1).optionsGetter()).toEqual({});
    expect(slot(0).optionsGetter()).toEqual({});
    cleanup();
  });

  test("a notify that reallocates identical inputs does not rebuild the queries", () => {
    const anchor = { index: 0, kind: "forward", startRow: undefined } as const;
    const tick = $state({ version: 0 });
    const { getPageQuery, getSingleQuery, cleanup } = setup({
      inputs: () => {
        void tick.version;
        return { pageSize: 4, anchor, settled: false };
      },
    });

    const pageCalls = getPageQuery.mock.calls.length;
    const singleCalls = getSingleQuery.mock.calls.length;

    tick.version += 1;
    flushSync();

    expect(getPageQuery).toHaveBeenCalledTimes(pageCalls);
    expect(getSingleQuery).toHaveBeenCalledTimes(singleCalls);
    cleanup();
  });

  test("slot options keep a stable identity while the ttl is unchanged", () => {
    const anchor = { index: 0, kind: "forward", startRow: undefined } as const;
    const tick = $state({ version: 0 });
    const { cleanup } = setup({
      inputs: () => {
        void tick.version;
        return { pageSize: 4, anchor, settled: false };
      },
    });

    const before = slot(1).optionsGetter();
    tick.version += 1;
    flushSync();
    expect(slot(1).optionsGetter()).toBe(before);
    cleanup();
  });

  test("an errored slot surfaces through error and keeps complete false", () => {
    const inputs: RowsQueryInputs<StartRow> = {
      pageSize: 4,
      anchor: { index: 0, kind: "forward", startRow: undefined },
      settled: false,
    };
    const { rows, cleanup } = setup({ inputs: () => inputs });

    expect(rows.error).toBeUndefined();

    const details = { type: "error", error: { type: "app", message: "boom" } };
    slot(1).setDetails(details);
    flushSync();

    expect(rows.error).toBe(details);
    expect(rows.complete).toBe(false);
    cleanup();
  });

  test("holds the last complete window through an incomplete swap, then releases", () => {
    const state = $state({
      inputs: {
        pageSize: 4,
        anchor: { index: 0, kind: "forward", startRow: undefined },
        settled: false,
      } as RowsQueryInputs<StartRow>,
      context: "ctx-a" as unknown,
    });
    const { rows, cleanup } = setup({
      inputs: () => state.inputs,
      listContext: () => state.context,
    });

    slot(1).setData([{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }, { id: "e" }]);
    slot(1).setDetails({ type: "complete" });
    flushSync();
    expect(rows.rowsLength).toBe(4);

    state.inputs = {
      pageSize: 4,
      anchor: { index: 4, kind: "forward", startRow: { id: "d" } },
      settled: false,
    };
    slot(1).setData([{ id: "e" }]);
    slot(1).setDetails({ type: "unknown" });
    flushSync();

    expect(rows.complete).toBe(false);
    expect(rows.rowsLength).toBe(4);
    expect(rows.firstRowIndex).toBe(0);
    expect(rows.rowAt(0)).toEqual({ id: "a" });
    expect(rows.atStart).toBe(true);
    expect(rows.atEnd).toBe(false);
    expect(rows.rowsEmpty).toBe(false);

    const heldSnapshot = rows.snapshot;
    slot(1).setData([{ id: "e" }, { id: "f" }]);
    flushSync();
    expect(rows.snapshot).toBe(heldSnapshot);

    slot(1).setData([{ id: "e" }, { id: "f" }, { id: "g" }, { id: "h" }]);
    slot(1).setDetails({ type: "complete" });
    flushSync();
    expect(rows.complete).toBe(true);
    expect(rows.firstRowIndex).toBe(4);
    expect(rows.rowsLength).toBe(4);
    expect(rows.rowAt(4)).toEqual({ id: "e" });
    cleanup();
  });

  test("drops the held window when the list context changes", () => {
    const state = $state({
      inputs: {
        pageSize: 4,
        anchor: { index: 4, kind: "forward", startRow: { id: "d" } },
        settled: false,
      } as RowsQueryInputs<StartRow>,
      context: "ctx-a" as unknown,
    });
    const { rows, cleanup } = setup({
      inputs: () => state.inputs,
      listContext: () => state.context,
    });

    slot(1).setData([{ id: "e" }, { id: "f" }]);
    slot(1).setDetails({ type: "complete" });
    flushSync();
    expect(rows.rowsLength).toBe(2);

    state.context = "ctx-b";
    state.inputs = {
      pageSize: 4,
      anchor: { index: 0, kind: "forward", startRow: undefined },
      settled: false,
    };
    slot(1).setData(undefined);
    slot(1).setDetails({ type: "unknown" });
    flushSync();

    expect(rows.complete).toBe(false);
    expect(rows.rowsLength).toBe(0);
    expect(rows.rowsEmpty).toBe(true);
    cleanup();
  });

  test("drops the held window on permalink navigation", () => {
    const state = $state({
      inputs: {
        pageSize: 4,
        anchor: { index: 0, kind: "forward", startRow: undefined },
        settled: false,
      } as RowsQueryInputs<StartRow>,
    });
    const { rows, cleanup } = setup({ inputs: () => state.inputs });

    slot(1).setData([{ id: "a" }, { id: "b" }]);
    slot(1).setDetails({ type: "complete" });
    flushSync();
    expect(rows.rowsLength).toBe(2);

    state.inputs = {
      pageSize: 4,
      anchor: { index: 1, kind: "permalink", id: "x" },
      settled: false,
    };
    slot(1).setData(undefined);
    slot(1).setDetails({ type: "unknown" });
    flushSync();

    expect(rows.rowsLength).toBe(0);
    expect(rows.rowsEmpty).toBe(true);
    expect(rows.complete).toBe(false);
    cleanup();
  });

  test("withholds a mid-list complete-and-empty overshoot and keeps serving the held window", () => {
    const state = $state({
      inputs: {
        pageSize: 4,
        anchor: { index: 0, kind: "forward", startRow: undefined },
        settled: false,
      } as RowsQueryInputs<StartRow>,
    });
    const { rows, cleanup } = setup({ inputs: () => state.inputs });

    slot(1).setData([{ id: "a" }, { id: "b" }]);
    slot(1).setDetails({ type: "complete" });
    flushSync();
    expect(rows.rowsLength).toBe(2);
    expect(rows.suppressedEmptyWindow).toBeNull();

    state.inputs = {
      pageSize: 4,
      anchor: { index: 10, kind: "forward", startRow: { id: "z" } },
      settled: false,
    };
    slot(1).setData([]);
    slot(1).setDetails({ type: "complete" });
    flushSync();
    expect(rows.rowsEmpty).toBe(false);
    expect(rows.complete).toBe(false);
    expect(rows.rowsLength).toBe(2);
    expect(rows.rowAt(0)).toEqual({ id: "a" });
    const suppressed = rows.suppressedEmptyWindow;
    expect(suppressed?.complete).toBe(true);
    expect(suppressed?.rowsEmpty).toBe(true);

    state.inputs = {
      pageSize: 4,
      anchor: { index: 10, kind: "backward", startRow: { id: "z" } },
      settled: false,
    };
    slot(1).setData(undefined);
    slot(1).setDetails({ type: "unknown" });
    flushSync();
    expect(rows.rowsLength).toBe(2);
    expect(rows.rowAt(0)).toEqual({ id: "a" });
    expect(rows.complete).toBe(false);
    expect(rows.suppressedEmptyWindow).toBeNull();

    slot(1).setData([{ id: "x" }, { id: "y" }]);
    slot(1).setDetails({ type: "complete" });
    flushSync();
    expect(rows.complete).toBe(true);
    expect(rows.rowsLength).toBe(2);
    expect(rows.suppressedEmptyWindow).toBeNull();
    cleanup();
  });

  test("a top-anchor complete-and-empty passes through as a genuinely empty list", () => {
    const state = $state({
      inputs: {
        pageSize: 4,
        anchor: { index: 0, kind: "forward", startRow: undefined },
        settled: false,
      } as RowsQueryInputs<StartRow>,
    });
    const { rows, cleanup } = setup({ inputs: () => state.inputs });

    slot(1).setData([{ id: "a" }]);
    slot(1).setDetails({ type: "complete" });
    flushSync();
    expect(rows.rowsLength).toBe(1);

    slot(1).setData([]);
    flushSync();
    expect(rows.rowsEmpty).toBe(true);
    expect(rows.complete).toBe(true);
    expect(rows.rowsLength).toBe(0);
    expect(rows.suppressedEmptyWindow).toBeNull();
    cleanup();
  });

  test("does not hold a complete-but-empty window", () => {
    const state = $state({
      inputs: {
        pageSize: 4,
        anchor: { index: 0, kind: "forward", startRow: undefined },
        settled: false,
      } as RowsQueryInputs<StartRow>,
    });
    const { rows, cleanup } = setup({ inputs: () => state.inputs });

    slot(1).setData([]);
    slot(1).setDetails({ type: "complete" });
    flushSync();
    expect(rows.rowsEmpty).toBe(true);

    state.inputs = {
      pageSize: 4,
      anchor: { index: 4, kind: "forward", startRow: { id: "d" } },
      settled: false,
    };
    slot(1).setData(undefined);
    slot(1).setDetails({ type: "unknown" });
    flushSync();

    expect(rows.rowsLength).toBe(0);
    expect(rows.complete).toBe(false);
    cleanup();
  });

  test("the single slot wins the error precedence", () => {
    const inputs: RowsQueryInputs<StartRow> = {
      pageSize: 4,
      anchor: { index: 1, kind: "permalink", id: "x" },
      settled: false,
    };
    const { rows, cleanup } = setup({ inputs: () => inputs });

    const mainDetails = { type: "error", error: { type: "app", message: "main" } };
    const singleDetails = { type: "error", error: { type: "app", message: "single" } };
    slot(1).setDetails(mainDetails);
    slot(0).setDetails(singleDetails);
    flushSync();

    expect(rows.error).toBe(singleDetails);
    cleanup();
  });
});
