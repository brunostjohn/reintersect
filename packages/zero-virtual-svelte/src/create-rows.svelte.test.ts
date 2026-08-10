import type { RowsQueryInputs } from "@rocicorp/zero-virtual/core";
import { flushSync } from "svelte";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { createRows } from "./create-rows.svelte";

interface Slot {
  queryGetter: () => unknown;
  optionsGetter: () => unknown;
  setData: (v: unknown) => void;
  setDetails: (v: { type: string }) => void;
}
const slots = vi.hoisted(() => [] as Slot[]);

vi.mock("@reintersect/zero-svelte", () => ({
  useZeroQuery: (queryGetter: () => unknown, optionsGetter: () => unknown) => {
    const store = $state<{ data: unknown; details: { type: string } }>({
      data: undefined,
      details: { type: "unknown" },
    });
    slots.push({
      queryGetter,
      optionsGetter,
      setData: (v) => {
        store.data = v;
      },
      setDetails: (v) => {
        store.details = v;
      },
    });
    return {
      get current() {
        return store.data;
      },
      get details() {
        return store.details;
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
}

function setup({ inputs, pageOptions }: SetupOptions) {
  const getPageQuery = vi.fn((opts: unknown) => ({
    query: { kind: "page", opts } as unknown,
    ...(pageOptions ? { options: pageOptions } : {}),
  }));
  const getSingleQuery = vi.fn((opts: unknown) => ({
    query: { kind: "single", opts } as unknown,
  }));
  const holder: { rows?: ReturnType<typeof createRows<Row, StartRow>> } = {};
  const cleanup = $effect.root(() => {
    holder.rows = createRows<Row, StartRow>({
      inputs,
      getPageQuery: () => getPageQuery as any,
      getSingleQuery: () => getSingleQuery as any,
      toStartRow: () => toStartRow,
    });
  });
  flushSync();
  const { rows } = holder;
  if (!rows) throw new Error("Expected rows store");
  return { rows, getPageQuery, getSingleQuery, cleanup };
}

describe("createRows (svelte staging over the core builders)", () => {
  test("forward anchor: main query is built (getters invoked) and rows assemble", () => {
    const inputs: RowsQueryInputs<StartRow> = {
      pageSize: 4,
      anchor: { index: 0, kind: "forward", startRow: undefined },
      settled: false,
    };
    const { rows, getPageQuery, cleanup } = setup({ inputs: () => inputs });

    expect(slots).toHaveLength(3);
    expect(slot(0).queryGetter()).toBeUndefined();
    const main = slot(1).queryGetter() as { kind: string; opts: unknown };
    expect(main.kind).toBe("page");
    expect(getPageQuery).toHaveBeenCalledWith({
      limit: 5, // pageSize + 1 (has-more sentinel)
      start: null,
      dir: "forward",
      settled: false,
    });
    expect(slot(2).queryGetter()).toBeUndefined();

    slot(1).setData([{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }, { id: "e" }]);
    slot(1).setDetails({ type: "complete" });
    flushSync();
    const snap = rows.current;
    expect(snap.rowsLength).toBe(4);
    expect(snap.complete).toBe(true);
    expect(snap.atStart).toBe(true);
    expect(snap.atEnd).toBe(false);
    expect(snap.rowAt(1)).toEqual({ id: "b" });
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
      limit: 3, // halfPageSize + 1
      start: { id: "x" },
      dir: "backward",
      settled: false,
    });
    expect(getPageQuery).toHaveBeenCalledWith({
      limit: 2, // halfPageSize
      start: { id: "x" },
      dir: "forward",
      settled: false,
    });

    slot(1).setData([{ id: "w" }]);
    slot(1).setDetails({ type: "complete" });
    slot(2).setData([{ id: "y" }]);
    slot(2).setDetails({ type: "complete" });
    flushSync();
    const snap = rows.current;
    expect(snap.rowAt(1)).toEqual({ id: "x" });
    expect(snap.rowAt(0)).toEqual({ id: "w" });
    expect(snap.rowAt(2)).toEqual({ id: "y" });
    expect(snap.complete).toBe(true);
    expect(snap.firstRowIndex).toBe(0);
    cleanup();
  });

  test("enabled: false disables the slot; ttl forwards as MaterializeOptions", () => {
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
    expect(slot(0).optionsGetter()).toEqual({});
    cleanup();
  });
});
