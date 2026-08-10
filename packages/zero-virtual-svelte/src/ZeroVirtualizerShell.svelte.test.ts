import type { QueryErrorDetails } from "@reintersect/database/zero";
import type { VirtualRow } from "@reintersect/zero-virtual/core";
import type { ZeroVirtualizerStore } from "./useZeroVirtualizer.svelte";
import { render } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { describe, expect, test } from "vitest";
import ShellHarness from "./ZeroVirtualizerShell.test.svelte";

interface Row {
  id: string;
}

interface StoreState {
  items: VirtualRow<Row>[];
  complete: boolean;
  rowsEmpty: boolean;
  permalinkNotFound: boolean;
  permalinkAnchorID: string | null;
  error: QueryErrorDetails | undefined;
}

function makeLiveStore(overrides: Partial<StoreState>) {
  const state = $state<StoreState>({
    items: [],
    complete: false,
    rowsEmpty: true,
    permalinkNotFound: false,
    permalinkAnchorID: null,
    error: undefined,
    ...overrides,
  });

  const store = {
    get items() {
      return state.items;
    },
    spaceBefore: 0,
    spaceAfter: 0,
    rowAt: (index: number) => state.items[index]?.row,
    get complete() {
      return state.complete;
    },
    get rowsEmpty() {
      return state.rowsEmpty;
    },
    get permalinkNotFound() {
      return state.permalinkNotFound;
    },
    get permalinkAnchorID() {
      return state.permalinkAnchorID;
    },
    get error() {
      return state.error;
    },
  } as unknown as ZeroVirtualizerStore<unknown, Row, Row>;

  return { store, patch: (patch: Partial<StoreState>) => Object.assign(state, patch) };
}

function makeStore(overrides: Partial<StoreState>) {
  return makeLiveStore(overrides).store;
}

const rows = (...ids: string[]): VirtualRow<Row>[] =>
  ids.map((id, index) => ({ index, key: id, row: { id } }));

const errorDetails = {
  type: "error",
  error: { type: "app", message: "boom" },
} as unknown as QueryErrorDetails;

describe("ZeroVirtualizerShell branch order", () => {
  test("renders rows when the window has any", () => {
    const { getByTestId, queryByTestId } = render(ShellHarness, {
      store: makeStore({ items: rows("a", "b"), complete: true, rowsEmpty: false }),
    });

    expect(getByTestId("row-a")).toBeTruthy();
    expect(getByTestId("row-b")).toBeTruthy();
    expect(queryByTestId("empty")).toBeNull();
    expect(queryByTestId("error")).toBeNull();
  });

  test("an error with no rows replaces everything", () => {
    const { getByTestId, queryByTestId } = render(ShellHarness, {
      store: makeStore({ error: errorDetails }),
    });

    expect(getByTestId("error")).toBeTruthy();
    expect(queryByTestId("empty")).toBeNull();
  });

  test("an error with rows keeps the list and takes the paging slot", () => {
    const { getByTestId } = render(ShellHarness, {
      store: makeStore({
        items: rows("a"),
        complete: false,
        rowsEmpty: false,
        error: errorDetails,
      }),
    });

    expect(getByTestId("row-a")).toBeTruthy();
    expect(getByTestId("error")).toBeTruthy();
  });

  test("an incomplete empty list shows the skeleton after the loader delay", async () => {
    const { findByTestId, queryByTestId } = render(ShellHarness, {
      store: makeStore({ complete: false }),
      loaderDelayMs: 0,
    });

    expect(queryByTestId("skeleton")).toBeNull();
    expect(await findByTestId("skeleton")).toBeTruthy();
    expect(queryByTestId("empty")).toBeNull();
  });

  test("a complete empty list shows the empty snippet", () => {
    const { getByTestId } = render(ShellHarness, {
      store: makeStore({ complete: true, rowsEmpty: true }),
    });

    expect(getByTestId("empty")).toBeTruthy();
  });

  test("a missing permalink shows its banner and keeps the list rendering", () => {
    const { getByTestId, queryByTestId } = render(ShellHarness, {
      store: makeStore({
        items: rows("a", "b"),
        complete: true,
        rowsEmpty: false,
        permalinkNotFound: true,
      }),
      permalinkID: "missing-id",
    });

    expect(getByTestId("permalink-not-found")).toBeTruthy();
    expect(getByTestId("row-a")).toBeTruthy();
    expect(queryByTestId("empty")).toBeNull();
  });

  test("permalinkPending holds the skeleton until the window is complete", () => {
    const { getByTestId, queryByTestId } = render(ShellHarness, {
      store: makeStore({
        items: rows("a", "b"),
        complete: false,
        rowsEmpty: false,
        permalinkAnchorID: "target",
      }),
      permalinkID: "target",
    });

    expect(getByTestId("skeleton")).toBeTruthy();
    expect(queryByTestId("row-a")).toBeNull();
  });

  test("a complete permalink window renders its rows, not the skeleton", () => {
    const { getByTestId, queryByTestId } = render(ShellHarness, {
      store: makeStore({
        items: rows("a", "b"),
        complete: true,
        rowsEmpty: false,
        permalinkAnchorID: "target",
      }),
      permalinkID: "target",
    });

    expect(getByTestId("row-a")).toBeTruthy();
    expect(queryByTestId("skeleton")).toBeNull();
  });

  test("a landed permalink window survives a later refetch without re-blanking", () => {
    const { store, patch } = makeLiveStore({
      items: rows("a", "b"),
      complete: true,
      rowsEmpty: false,
      permalinkAnchorID: "target",
    });
    const { getByTestId, queryByTestId } = render(ShellHarness, {
      store,
      permalinkID: "target",
    });

    expect(getByTestId("row-a")).toBeTruthy();

    patch({ complete: false });
    flushSync();
    expect(getByTestId("row-a")).toBeTruthy();
    expect(queryByTestId("skeleton")).toBeNull();
  });

  test("navigating to a new permalink re-arms the pending skeleton", async () => {
    const { store, patch } = makeLiveStore({
      items: rows("a", "b"),
      complete: true,
      rowsEmpty: false,
      permalinkAnchorID: "target",
    });
    const { getByTestId, queryByTestId, rerender } = render(ShellHarness, {
      store,
      permalinkID: "target",
    });

    expect(getByTestId("row-a")).toBeTruthy();

    patch({ complete: false, permalinkAnchorID: "next" });
    await rerender({ permalinkID: "next" });
    expect(getByTestId("skeleton")).toBeTruthy();
    expect(queryByTestId("row-a")).toBeNull();
  });

  test("a complete window with no rows shows the empty snippet even when a count claims rows", () => {
    const { getByTestId } = render(ShellHarness, {
      store: makeStore({ complete: true, rowsEmpty: false }),
    });

    expect(getByTestId("empty")).toBeTruthy();
  });

  test("renders a placeholder for an unloaded row", () => {
    const { container } = render(ShellHarness, {
      store: makeStore({
        items: [{ index: 0, key: 0, row: undefined }],
        complete: false,
        rowsEmpty: false,
      }),
    });

    expect(container.querySelector("[data-zero-virtual-placeholder]")).toBeTruthy();
  });
});
