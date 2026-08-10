import {
  observeElementOffset,
  observeElementRect,
  type RowsQueryInputs,
  type RowsSnapshot,
} from "@rocicorp/zero-virtual/core";
import { flushSync } from "svelte";
import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  type CreateZeroVirtualizerOptions,
  createZeroVirtualizer,
} from "./create-zero-virtualizer.svelte";

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverStub);
vi.stubGlobal("CSS", { escape: (value: string) => value, supports: () => false });

const rowsMock = vi.hoisted(() => ({
  read: null as (() => RowsSnapshot<unknown>) | null,
  capturedInputs: null as (() => RowsQueryInputs<unknown>) | null,
}));

vi.mock("./create-rows.svelte", () => ({
  createRows: (options: { inputs: () => RowsQueryInputs<unknown> }) => {
    rowsMock.capturedInputs = options.inputs;
    return {
      get current() {
        const { read } = rowsMock;
        if (!read) throw new Error("Expected a mocked rows store");
        return read();
      },
    };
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

function makeOptions(el: HTMLElement): CreateZeroVirtualizerOptions<unknown, unknown, unknown> {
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
  rowsMock.capturedInputs = null;
});

describe("createZeroVirtualizer (svelte wrapper wiring)", () => {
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
      const virtualizer = createZeroVirtualizer(() => makeOptions(el));

      expect(virtualizer.current.items.map((it) => it.key)).toEqual(["a", "b", "c"]);
      expect(virtualizer.current.total).toBe(3); // atStart && atEnd → exact
      expect(virtualizer.current.spaceBefore).toBe(0);
      expect(virtualizer.current.spaceAfter).toBe(0);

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
      expect(virtualizer.current.items).toHaveLength(4);
      expect(virtualizer.current.total).toBeUndefined(); // end no longer reached
      expect(virtualizer.current.spaceAfter).toBe(0);
    });
    cleanup();
  });

  test("feeds live query inputs to the rows layer", () => {
    const el = document.createElement("div");
    const rows = makeRows({});
    rowsMock.read = () => rows;

    const cleanup = $effect.root(() => {
      createZeroVirtualizer(() => makeOptions(el));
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

  test("result exposes the resolved wiring with stable identity", () => {
    const el = document.createElement("div");
    const rowsData = [{ id: "a" }];
    const rowsBox = $state({ current: makeRows({}) });
    rowsMock.read = () => rowsBox.current;

    const cleanup = $effect.root(() => {
      const getScrollElement = () => el;
      const virtualizer = createZeroVirtualizer(() => ({
        ...makeOptions(el),
        getScrollElement,
      }));
      flushSync();

      expect(virtualizer.current.options.getScrollElement).toBe(getScrollElement);
      expect(virtualizer.current.options.observeElementRect).toBe(observeElementRect);
      expect(virtualizer.current.options.observeElementOffset).toBe(observeElementOffset);
      expect(virtualizer.current.scrollElement).toBe(el);

      const before = virtualizer.current.options;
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
      expect(virtualizer.current.items).toHaveLength(1);
      expect(virtualizer.current.options).toBe(before);
    });
    cleanup();
  });

  test("permalink option shapes the initial query inputs", () => {
    const el = document.createElement("div");
    const rows = makeRows({});
    rowsMock.read = () => rows;

    const cleanup = $effect.root(() => {
      createZeroVirtualizer(() => ({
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
});
