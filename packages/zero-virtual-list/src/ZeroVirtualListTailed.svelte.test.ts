import { render } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { createScroller, installResizeObserver } from "#__test__/listHarness.svelte";
import { BASE_MS, type Row, rowAt, STEP_MS, sourceOf } from "#__test__/rowSource";
import { type MockQueryMarker, zeroQueryMock } from "#__test__/zeroQueryMock.svelte";
import Harness from "./ZeroVirtualListTailed.test.svelte";

vi.mock("@reintersect/zero-svelte", () => import("#__test__/zeroQueryMock.svelte"));

const ROW_HEIGHT = 24;

beforeEach(() => {
  installResizeObserver();
  document.body.innerHTML = "";
  zeroQueryMock.reset();
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(() => ROW_HEIGHT);
});

const settle = async () => {
  for (const _ of Array.from({ length: 8 }).keys()) {
    flushSync();
    await Promise.resolve();
  }

  flushSync();
};

const serveFrom = (source: ReturnType<typeof sourceOf>) => {
  zeroQueryMock.autoServe = (marker: MockQueryMarker) => {
    if (marker.dir === "single") {
      const { id } = marker.start as { id: string };
      return source.rows.find((row) => row.id === id) ?? null;
    }

    return source.page({
      dir: marker.dir === "forward" ? "forward" : "backward",
      limit: marker.limit,
      start: marker.start as { id: string; createdAt: number } | null,
    });
  };
};

const streaming = (body: string): Row => ({
  id: "streaming",
  createdAt: BASE_MS + 999 * STEP_MS,
  kind: body,
});

describe("ZeroVirtualListTailed", () => {
  test("keeps registered row readers on their own rows until a shrinking tail unmounts", async () => {
    serveFrom(sourceOf(4));
    const scroller = createScroller(600);
    const state = $state({
      tailRows: sourceOf(4).rows.map((row) => ({ ...row, id: `tail-${row.id}` })),
    });
    const { queryByTestId, component } = render(Harness, {
      scroller: scroller.element,
      get tailRows() {
        return state.tailRows;
      },
    });
    await settle();

    const originalRows = {
      r0: "r0",
      r1: "r1",
      r2: "r2",
      r3: "r3",
      "tail-r0": "tail-r0",
      "tail-r1": "tail-r1",
      "tail-r2": "tail-r2",
      "tail-r3": "tail-r3",
    };
    expect(component.readRegisteredRows()).toEqual(originalRows);

    state.tailRows = [streaming("new")];

    expect(component.readRegisteredRows()).toEqual(originalRows);
    await settle();

    expect(component.readRegisteredRows()).toEqual({
      r0: "r0",
      r1: "r1",
      r2: "r2",
      r3: "r3",
      streaming: "streaming",
    });
    expect(queryByTestId("row-tail-r3")).toBeNull();
    expect(queryByTestId("row-streaming")).not.toBeNull();
  });

  test("renders tail rows after the loaded run", async () => {
    const source = sourceOf(4);
    serveFrom(source);
    const scroller = createScroller(600);
    const props = $state({ tailRows: [streaming("part")] as readonly Row[] });

    const { getByTestId } = render(Harness, {
      scroller: scroller.element,
      get tailRows() {
        return props.tailRows;
      },
    });
    await settle();

    const sizer = document.querySelector("[data-virtual-sizer]");
    const keys = [...(sizer?.querySelectorAll("[data-vrow-key]") ?? [])].map(
      (node) => (node as HTMLElement).dataset.vrowKey,
    );

    expect(keys).toEqual(["r0", "r1", "r2", "r3", "streaming"]);
    const tailRow = getByTestId("row-streaming");
    expect(tailRow.dataset.kind).toBe("part");

    props.tailRows = [streaming("continued")];
    await settle();

    expect(getByTestId("row-streaming")).toBe(tailRow);
    expect(tailRow.dataset.kind).toBe("continued");
  });

  test("keeps the same DOM node when a tail row hands over to the run", async () => {
    const source = sourceOf(4);
    serveFrom(source);
    const scroller = createScroller(600);
    const props = $state({ tailRows: [streaming("part")] as readonly Row[] });

    render(Harness, {
      scroller: scroller.element,
      get tailRows() {
        return props.tailRows;
      },
    });
    await settle();

    const before = document.querySelector('[data-vrow-key="streaming"]');
    expect(before).not.toBeNull();

    source.rows.push({ ...streaming("persisted"), createdAt: BASE_MS + 4 * STEP_MS });
    serveFrom(source);
    await settle();

    const after = document.querySelector('[data-vrow-key="streaming"]');

    expect(after).toBe(before);
    expect(after?.querySelector("[data-testid=row-streaming]")?.getAttribute("data-kind")).toBe(
      "persisted",
    );

    props.tailRows = [];
    await settle();

    expect(document.querySelector('[data-vrow-key="streaming"]')).toBe(before);
  });

  test("keeps the sizer whole when the tail departs before the run carries its key", async () => {
    const source = sourceOf(4);
    serveFrom(source);
    const scroller = createScroller(600);
    const props = $state({ tailRows: [streaming("part")] as readonly Row[] });

    render(Harness, {
      scroller: scroller.element,
      get tailRows() {
        return props.tailRows;
      },
    });
    await settle();

    const sizer = document.querySelector("[data-virtual-sizer]") as HTMLElement;
    const before = document.querySelector('[data-vrow-key="streaming"]');
    const { height } = sizer.style;

    props.tailRows = [];
    await settle();

    expect(document.querySelector('[data-vrow-key="streaming"]')).toBe(before);
    expect(sizer.style.height).toBe(height);

    source.rows.push({ ...streaming("persisted"), createdAt: BASE_MS + 4 * STEP_MS });
    serveFrom(source);
    await settle();

    expect(document.querySelector('[data-vrow-key="streaming"]')).toBe(before);
    expect(sizer.style.height).toBe(height);
    expect(before?.querySelector("[data-testid=row-streaming]")?.getAttribute("data-kind")).toBe(
      "persisted",
    );
  });

  test("renders a tail-only list before any run row exists", async () => {
    zeroQueryMock.autoServe = () => [];
    const scroller = createScroller(600);
    const props = $state({ tailRows: [streaming("first")] as readonly Row[] });

    const { getByTestId, queryByTestId } = render(Harness, {
      scroller: scroller.element,
      get tailRows() {
        return props.tailRows;
      },
    });
    await settle();

    expect(queryByTestId("empty")).toBeNull();
    expect(getByTestId("row-streaming")).not.toBeNull();
  });

  test("proves the end at the last tail row while the run is still unseeded", async () => {
    const scroller = createScroller(600);

    const { getByTestId } = render(Harness, {
      scroller: scroller.element,
      tailRows: [streaming("part")] as readonly Row[],
    });
    await settle();

    const row = getByTestId("row-streaming");

    expect(row.dataset.prev).toBe("unknown");
    expect(row.dataset.next).toBe("edge");
  });

  test("hands the run's last row a tail neighbour and keeps the tail's end proven", async () => {
    const source = sourceOf(4);
    serveFrom(source);
    const scroller = createScroller(600);

    const { getByTestId } = render(Harness, {
      scroller: scroller.element,
      tailRows: [streaming("part")] as readonly Row[],
    });
    await settle();

    expect(getByTestId("row-r3").dataset.next).toBe("row");
    expect(getByTestId("row-streaming").dataset.prev).toBe("row");
    expect(getByTestId("row-streaming").dataset.next).toBe("edge");
  });

  test("reserves end padding for occluding chrome", async () => {
    const source = sourceOf(4);
    serveFrom(source);
    const bare = createScroller(600);
    const inset = createScroller(600);

    render(Harness, { scroller: bare.element, tailRows: [] });
    await settle();
    const bareHeight = (document.querySelector("[data-virtual-sizer]") as HTMLElement).style.height;

    document.body.innerHTML = "";
    render(Harness, { scroller: inset.element, tailRows: [], endInset: 120 });
    await settle();
    const insetHeight = (document.querySelector("[data-virtual-sizer]") as HTMLElement).style
      .height;

    expect(Number.parseFloat(insetHeight) - Number.parseFloat(bareHeight)).toBe(120);
  });

  test("exposes tail rows in the controller total but not in loadedRows", async () => {
    const source = sourceOf(4);
    serveFrom(source);
    const scroller = createScroller(600);
    const props = $state({ tailRows: [streaming("part")] as readonly Row[] });

    const { component } = render(Harness, {
      scroller: scroller.element,
      get tailRows() {
        return props.tailRows;
      },
    });
    await settle();
    const controller = (component as unknown as { handle: () => unknown }).handle() as {
      total: number;
      loadedRows: readonly Row[];
    };

    expect(controller.loadedRows.map((row) => row.id)).toEqual(["r0", "r1", "r2", "r3"]);
    expect(controller.total).toBe(5);
    expect(rowAt(0).id).toBe("r0");
  });
});
