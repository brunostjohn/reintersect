import type { RowsQueryInputs, RowsSnapshot } from "@reintersect/zero-virtual/core";
import { observeElementOffset, observeElementRect } from "@reintersect/zero-virtual/core";
import { flushSync } from "svelte";
import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  useZeroVirtualizer,
  type ZeroVirtualizerOptions,
  type ZeroVirtualizerStore,
} from "./useZeroVirtualizer.svelte";

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverStub);
vi.stubGlobal("CSS", { escape: (value: string) => value, supports: () => false });

const rowsMock = vi.hoisted(() => ({
  read: null as (() => RowsSnapshot<unknown>) | null,
  readSuppressed: null as (() => RowsSnapshot<unknown> | null) | null,
  error: undefined as unknown,
  capturedInputs: null as (() => RowsQueryInputs<unknown>) | null,
  capturedOnRowsInvalidated: null as ((keys: readonly (string | number)[]) => void) | null,
}));

vi.mock("./useZeroVirtualizerRows.svelte", () => ({
  ZeroVirtualizerRows: class ZeroVirtualizerRowsStub {
    constructor(options: {
      inputs: () => RowsQueryInputs<unknown>;
      onRowsInvalidated?: (keys: readonly (string | number)[]) => void;
    }) {
      rowsMock.capturedInputs = options.inputs;
      rowsMock.capturedOnRowsInvalidated = options.onRowsInvalidated ?? null;
    }

    get snapshot() {
      const { read } = rowsMock;
      if (!read) throw new Error("Expected a mocked rows store");
      return read();
    }

    get suppressedEmptyWindow() {
      return rowsMock.readSuppressed?.() ?? null;
    }

    get error() {
      return rowsMock.error;
    }
  },
}));

const capturedInputs = (): (() => RowsQueryInputs<unknown>) => {
  const inputs = rowsMock.capturedInputs;
  if (!inputs) throw new Error("Expected captured query inputs");
  return inputs;
};

function makeRows(overrides: Partial<RowsSnapshot<unknown>>): RowsSnapshot<unknown> {
  return {
    rowAt: () => undefined,
    rowsLength: 0,
    complete: false,
    rowsEmpty: true,
    atStart: false,
    atEnd: false,
    firstRowIndex: 0,
    permalinkNotFound: false,
    permalinkRow: undefined,
    ...overrides,
  };
}

const EST = 48;

function makeOptions(el: HTMLElement): ZeroVirtualizerOptions<unknown, unknown, unknown> {
  return {
    estimateSize: () => EST,
    getRowKey: (row) => (row as { id: string }).id,
    listContextParams: {},
    getScrollElement: () => el,
    getPageQuery: () => ({ query: null as never }),
    getSingleQuery: () => ({ query: null as never }),
    toStartRow: (row) => row,
  };
}

beforeEach(() => {
  rowsMock.read = null;
  rowsMock.readSuppressed = null;
  rowsMock.error = undefined;
  rowsMock.capturedInputs = null;
  rowsMock.capturedOnRowsInvalidated = null;
});

describe("ZeroVirtualizerStore (svelte wrapper wiring)", () => {
  test("renders a snapshot and reacts to row updates", () => {
    const el = document.createElement("div");
    const rowsData = [{ id: "a" }, { id: "b" }, { id: "c" }];
    const rowsBox = $state({
      current: makeRows({
        rowsLength: 3,
        complete: true,
        rowsEmpty: false,
        atStart: true,
        atEnd: true,
        firstRowIndex: 0,
        rowAt: (i) => rowsData[i],
      }),
    });
    rowsMock.read = () => rowsBox.current;

    const cleanup = $effect.root(() => {
      const virtualizer = useZeroVirtualizer(() => makeOptions(el));

      expect(virtualizer.items.map((it) => it.key)).toEqual(["a", "b", "c"]);
      expect(virtualizer.total).toBe(3);
      expect(virtualizer.spaceBefore).toBe(0);
      expect(virtualizer.spaceAfter).toBe(0);

      const more = [...rowsData, { id: "d" }];
      rowsBox.current = makeRows({
        rowsLength: 4,
        complete: true,
        rowsEmpty: false,
        atStart: true,
        atEnd: false,
        firstRowIndex: 0,
        rowAt: (i) => more[i],
      });
      flushSync();
      expect(virtualizer.items).toHaveLength(4);
      expect(virtualizer.total).toBeUndefined();
      expect(virtualizer.spaceAfter).toBe(0);
    });
    cleanup();
  });

  test("feeds live query inputs to the rows layer", () => {
    const el = document.createElement("div");
    const rows = makeRows({});
    rowsMock.read = () => rows;

    const cleanup = $effect.root(() => {
      useZeroVirtualizer(() => makeOptions(el));
      flushSync();
      const inputs = capturedInputs();
      expect(inputs().anchor).toEqual({
        index: 0,
        kind: "forward",
        startRow: undefined,
      });
      expect(inputs().pageSize).toBeGreaterThanOrEqual(50);
      expect(inputs().settled).toBe(false);
    });
    cleanup();
  });

  test("exposes the resolved wiring with a stable options identity", () => {
    const el = document.createElement("div");
    const rowsData = [{ id: "a" }];
    const rowsBox = $state({ current: makeRows({}) });
    rowsMock.read = () => rowsBox.current;

    const cleanup = $effect.root(() => {
      const getScrollElement = () => el;
      const virtualizer = useZeroVirtualizer(() => ({
        ...makeOptions(el),
        getScrollElement,
      }));
      flushSync();

      expect(virtualizer.options.getScrollElement).toBe(getScrollElement);
      expect(virtualizer.options.observeElementRect).toBe(observeElementRect);
      expect(virtualizer.options.observeElementOffset).toBe(observeElementOffset);
      expect(virtualizer.scrollElement).toBe(el);

      const before = virtualizer.options;
      rowsBox.current = makeRows({
        rowsLength: 1,
        complete: true,
        rowsEmpty: false,
        atStart: true,
        atEnd: true,
        firstRowIndex: 0,
        rowAt: (i) => rowsData[i],
      });
      flushSync();
      expect(virtualizer.items).toHaveLength(1);
      expect(virtualizer.options).toBe(before);
    });
    cleanup();
  });

  test("permalink option shapes the initial query inputs", () => {
    const el = document.createElement("div");
    const rows = makeRows({});
    rowsMock.read = () => rows;

    const cleanup = $effect.root(() => {
      useZeroVirtualizer(() => ({
        ...makeOptions(el),
        permalinkID: "row-42",
      }));
      flushSync();
      expect(capturedInputs()().anchor).toEqual({
        index: 1,
        kind: "permalink",
        id: "row-42",
      });
    });
    cleanup();
  });

  test("evaluates the options closure once per reactive pass", () => {
    const el = document.createElement("div");
    rowsMock.read = () => makeRows({});
    const options = vi.fn(() => makeOptions(el));

    const cleanup = $effect.root(() => {
      useZeroVirtualizer(options);
      flushSync();
      expect(options).toHaveBeenCalledTimes(1);
    });
    cleanup();
  });

  test("a core notify does not restage the options bag", () => {
    const el = document.createElement("div");
    const rows = makeRows({});
    rowsMock.read = () => rows;

    const cleanup = $effect.root(() => {
      const virtualizer = useZeroVirtualizer(() => makeOptions(el));
      flushSync();

      const setOptions = vi.spyOn(virtualizer.__baseVirtualizer, "setOptions");
      virtualizer.__baseVirtualizer.afterDOMUpdate();
      flushSync();

      expect(setOptions).not.toHaveBeenCalled();
    });
    cleanup();
  });

  test("propagates the rows error channel", () => {
    const el = document.createElement("div");
    rowsMock.read = () => makeRows({});
    const details = { type: "error", error: { type: "app", message: "boom" } };
    rowsMock.error = details;

    const cleanup = $effect.root(() => {
      const virtualizer = useZeroVirtualizer(() => makeOptions(el));
      expect(virtualizer.error).toBe(details);
    });
    cleanup();
  });

  test("projects loaded rows out of the rendered window", () => {
    const el = document.createElement("div");
    const rowsData = [{ id: "a" }, { id: "b" }];
    rowsMock.read = () =>
      makeRows({
        rowsLength: 2,
        complete: true,
        rowsEmpty: false,
        atStart: true,
        atEnd: true,
        firstRowIndex: 0,
        rowAt: (i) => rowsData[i],
      });

    const cleanup = $effect.root(() => {
      const virtualizer = useZeroVirtualizer(() => makeOptions(el));
      expect(virtualizer.loadedRows).toEqual(rowsData);
    });
    cleanup();
  });

  test("an options-only change still runs the core's commit pass", () => {
    const el = document.createElement("div");
    const rows = makeRows({});
    rowsMock.read = () => rows;
    const scrollState = $state<{ current: unknown }>({ current: null });
    const stable = makeOptions(el);

    const cleanup = $effect.root(() => {
      const virtualizer = useZeroVirtualizer(() => ({
        ...stable,
        scrollState: scrollState.current as never,
      }));
      flushSync();

      const afterDOMUpdate = vi.spyOn(virtualizer.__baseVirtualizer, "afterDOMUpdate");
      scrollState.current = { anchor: {}, scrollTop: 120 };
      flushSync();

      expect(afterDOMUpdate).toHaveBeenCalled();
    });
    cleanup();
  });

  test("attaches once the scroll element resolves late", () => {
    const el = document.createElement("div");
    rowsMock.read = () => makeRows({});
    const host = $state<{ current: HTMLElement | null }>({ current: null });

    const cleanup = $effect.root(() => {
      const virtualizer = useZeroVirtualizer(() => ({
        ...makeOptions(el),
        getScrollElement: () => host.current,
      }));
      flushSync();

      const attach = vi.spyOn(virtualizer.__baseVirtualizer, "attach");
      host.current = el;
      flushSync();

      expect(attach).toHaveBeenCalledWith(el);
    });
    cleanup();
  });

  test("does not re-attach when only the rows change", () => {
    const el = document.createElement("div");
    const rowsBox = $state({ current: makeRows({}) });
    rowsMock.read = () => rowsBox.current;

    const cleanup = $effect.root(() => {
      const virtualizer = useZeroVirtualizer(() => makeOptions(el));
      flushSync();

      const attach = vi.spyOn(virtualizer.__baseVirtualizer, "attach");
      rowsBox.current = makeRows({ rowsLength: 1, rowsEmpty: false });
      flushSync();

      expect(attach).not.toHaveBeenCalled();
    });
    cleanup();
  });

  test("routes a suppressed empty window through core recovery before restoring the served rows", () => {
    const el = document.createElement("div");
    const held = makeRows({
      rowsLength: 2,
      rowsEmpty: false,
      firstRowIndex: 0,
      rowAt: (i) => [{ id: "a" }, { id: "b" }][i],
    });
    const empty = makeRows({ complete: true, rowsEmpty: true, firstRowIndex: 10 });
    const suppressedBox = $state<{ current: RowsSnapshot<unknown> | null }>({ current: null });
    rowsMock.read = () => held;
    rowsMock.readSuppressed = () => suppressedBox.current;

    const cleanup = $effect.root(() => {
      const virtualizer = useZeroVirtualizer(() => makeOptions(el));
      flushSync();

      const setRows = vi.spyOn(virtualizer.__baseVirtualizer, "setRows");
      const reconcileRows = vi.spyOn(virtualizer.__baseVirtualizer, "reconcileRows");
      suppressedBox.current = empty;
      flushSync();

      expect(setRows.mock.calls.map(([rows]) => rows)).toEqual([empty, held]);
      expect(reconcileRows).toHaveBeenCalledTimes(2);
      expect(virtualizer.items).toHaveLength(2);
    });
    cleanup();
  });

  test("a snapshot pulled before the rows watch ingests is not pinned stale", () => {
    const el = document.createElement("div");
    const rowsData = [{ id: "a" }, { id: "b" }, { id: "c" }];
    const rowsBox = $state({
      current: makeRows({
        rowsLength: 3,
        complete: true,
        rowsEmpty: false,
        atStart: true,
        atEnd: true,
        rowAt: (i) => rowsData[i],
      }),
    });
    rowsMock.read = () => rowsBox.current;

    const holder: { virtualizer?: ZeroVirtualizerStore<unknown, unknown, unknown> } = {};
    const seen: number[] = [];
    const readerCleanup = $effect.root(() => {
      $effect.pre(() => {
        void rowsBox.current;
        if (holder.virtualizer) seen.push(holder.virtualizer.items.length);
      });
    });
    const storeCleanup = $effect.root(() => {
      holder.virtualizer = useZeroVirtualizer(() => makeOptions(el));
    });
    flushSync();

    const more = [...rowsData, { id: "d" }];
    rowsBox.current = makeRows({
      rowsLength: 4,
      complete: true,
      rowsEmpty: false,
      atStart: true,
      atEnd: true,
      rowAt: (i) => more[i],
    });
    flushSync();
    expect(seen.at(0)).toBe(3);
    expect(seen.at(-1)).toBe(4);
    storeCleanup();
    readerCleanup();
  });

  test("forwards rows invalidations to the core measurement ledger", () => {
    const el = document.createElement("div");
    rowsMock.read = () => makeRows({});

    const cleanup = $effect.root(() => {
      const virtualizer = useZeroVirtualizer(() => makeOptions(el));
      flushSync();

      const invalidate = vi.spyOn(virtualizer.__baseVirtualizer, "invalidateMeasuredHeights");
      rowsMock.capturedOnRowsInvalidated?.(["a", "b"]);
      expect(invalidate).toHaveBeenCalledWith(["a", "b"]);
    });
    cleanup();
  });

  test("detaches the core on teardown", () => {
    const el = document.createElement("div");
    rowsMock.read = () => makeRows({});
    const detach = vi.fn();

    const cleanup = $effect.root(() => {
      const virtualizer = useZeroVirtualizer(() => makeOptions(el));
      flushSync();
      vi.spyOn(virtualizer.__baseVirtualizer, "detach").mockImplementation(detach);
    });
    cleanup();
    expect(detach).toHaveBeenCalled();
  });
});
