import { render } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { createScroller, fireResize, installResizeObserver } from "#__test__/listHarness.svelte";
import { BASE_MS, type Row, STEP_MS, sourceOf } from "#__test__/rowSource";
import { type MockQueryMarker, pageKey, zeroQueryMock } from "#__test__/zeroQueryMock.svelte";
import Harness from "./ZeroVirtualList.test.svelte";

vi.mock("@reintersect/zero-svelte", () => import("#__test__/zeroQueryMock.svelte"));

const ROW_HEIGHT = 24;

const rowRect = {
  top: 0,
  left: 0,
  right: 300,
  bottom: ROW_HEIGHT,
  width: 300,
  height: ROW_HEIGHT,
  x: 0,
  y: 0,
} as DOMRect;

beforeEach(() => {
  installResizeObserver();
  document.body.innerHTML = "";
  zeroQueryMock.reset();
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(() => rowRect);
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

const serveInitialOnly = (source: ReturnType<typeof sourceOf>) => {
  zeroQueryMock.autoServe = (marker: MockQueryMarker) =>
    marker.start === null ? source.rows.slice(0, marker.limit) : undefined;
};

const initialPageKey = (limit = 10) => pageKey("page", { dir: "forward", limit, start: null });

const singleKey = (id: string) => pageKey("single", { dir: "single", limit: 1, start: { id } });

describe("ZeroVirtualList DOM contract", () => {
  test("navigation-owned scrolling and its stationary idle callback keep their revision", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    serveFrom(sourceOf(8));
    const scroller = createScroller(120);
    scroller.setScrollHeight(800);
    const rendered = render(Harness, {
      scroller: scroller.element,
      count: 8,
      pageSize: 10,
      listDir: "forward",
    });
    await settle();
    const controller = rendered.component.handle();
    const initial = controller?.navigationInteraction ?? 0;
    controller?.navigateToKey("r6");
    await settle();
    expect(controller?.navigationInteraction).toBe(initial + 1);
    zeroQueryMock.autoServe = () => undefined;
    controller?.navigateToKey("unresolved");
    await settle();
    expect(controller?.navigationPending).toBe(true);
    await vi.advanceTimersByTimeAsync(200);
    await settle();
    expect(controller?.navigationInteraction).toBe(initial + 2);
    expect(controller?.navigationPending).toBe(true);

    scroller.gesture(33);
    await settle();
    expect(controller?.navigationInteraction).toBe(initial + 3);
    expect(controller?.navigationPending).toBe(false);
    controller?.scrollToStart();
    await vi.advanceTimersByTimeAsync(200);
    await settle();
    expect(scroller.element.scrollTop).toBe(0);
    expect(controller?.navigationInteraction).toBe(initial + 4);
    rendered.unmount();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  test("ensuring a visible reply leaves scroll position unchanged and adds no highlight", async () => {
    const source = sourceOf(8);
    serveFrom(source);
    const scroller = createScroller(400);
    scroller.setScrollHeight(800);
    const rendered = render(Harness, {
      scroller: scroller.element,
      count: 8,
      pageSize: 10,
      listDir: "forward",
    });
    await settle();
    const initialOffset = scroller.element.scrollTop;
    rendered.component.handle()?.ensureVisible("r1");
    await settle();

    expect(scroller.element.scrollTop).toBe(initialOffset);
    expect(rendered.container.querySelector("[data-navigation-target]")).toBeNull();
    expect(rendered.container.querySelector("[data-permalink-target]")).toBeNull();
    rendered.unmount();
  });

  test("in-page navigation replaces the old permalink highlight and retriggers its destination", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    const source = sourceOf(8);
    serveFrom(source);
    const scroller = createScroller(400);
    scroller.setScrollHeight(800);
    const rendered = render(Harness, {
      scroller: scroller.element,
      count: 8,
      pageSize: 10,
      listDir: "forward",
      permalinkID: "r0",
    });
    await settle();
    const controller = rendered.component.handle();
    expect(
      rendered.container.querySelector('[data-vrow-key="r0"][data-permalink-target]'),
    ).not.toBeNull();

    controller?.navigateToKey("r1");
    await settle();
    await vi.advanceTimersByTimeAsync(20);
    flushSync();

    expect(rendered.container.querySelector("[data-permalink-target]")).toBeNull();
    expect(
      rendered.container.querySelector('[data-vrow-key="r1"][data-navigation-target]'),
    ).not.toBeNull();
    controller?.navigateToKey("r1");
    flushSync();
    expect(rendered.container.querySelector("[data-navigation-target]")).toBeNull();
    await vi.advanceTimersByTimeAsync(20);
    flushSync();
    expect(
      rendered.container.querySelector('[data-vrow-key="r1"][data-navigation-target]'),
    ).not.toBeNull();

    rendered.unmount();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  test("far loaded destinations approach locally instead of gliding the full cached run", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    const source = sourceOf(60);
    serveFrom(source);
    const scroller = createScroller(120);
    scroller.setScrollHeight(60 * ROW_HEIGHT);
    const rendered = render(Harness, {
      scroller: scroller.element,
      pageSize: 60,
      listDir: "forward",
    });
    await settle();
    expect(rendered.component.handle()?.loadedRows).toHaveLength(60);
    rendered.component.handle()?.navigateToKey("r40");
    expect(scroller.element.scrollTop).toBeGreaterThan(600);
  });

  test("a final permalink centers using trailing content outside the list", async () => {
    vi.useFakeTimers();
    const source = sourceOf(8);
    serveFrom(source);
    const scroller = createScroller(120);
    scroller.setScrollHeight(600);
    render(Harness, {
      scroller: scroller.element,
      pageSize: 10,
      listDir: "forward",
      permalinkID: "r7",
    });
    await settle();
    await vi.advanceTimersByTimeAsync(300);
    await settle();
    expect(scroller.element.scrollTop).toBeGreaterThan(8 * ROW_HEIGHT - 120);
    vi.useRealTimers();
  });

  test("controller viewportRows uses the actual range without overscan rows", async () => {
    const source = sourceOf(60);
    serveFrom(source);
    const scroller = createScroller(120);
    scroller.setScrollHeight(60 * ROW_HEIGHT);

    const rendered = render(Harness, {
      scroller: scroller.element,
      count: 60,
      pageSize: 50,
      listDir: "forward",
    });
    await settle();

    expect(rendered.container.querySelector('[data-vrow-key="r5"]')).not.toBeNull();
    expect(rendered.component.handle()?.viewportRows).toEqual({
      first: source.rows[0],
      last: source.rows[4],
      center: source.rows[2],
    });

    scroller.gesture(96);
    await settle();

    expect(rendered.component.handle()?.viewportRows).toEqual({
      first: source.rows[4],
      last: source.rows[8],
      center: source.rows[6],
    });
  });

  test("viewportInsetTop excludes fully occluded rows and keeps partial intersections", async () => {
    const source = sourceOf(60);
    serveFrom(source);
    const scroller = createScroller(120);
    scroller.setScrollHeight(60 * ROW_HEIGHT);

    const rendered = render(Harness, {
      scroller: scroller.element,
      count: 60,
      pageSize: 50,
      listDir: "forward",
      viewportInsetTop: 48,
    });
    await settle();

    const rowZero = rendered.container.querySelector('[data-vrow-key="r0"]') as HTMLElement;
    fireResize(rowZero, 48);
    flushSync();

    expect(rendered.container.querySelector('[data-vrow-key="r4"]')).not.toBeNull();
    expect(rendered.component.handle()?.viewportRows).toEqual({
      first: source.rows[1],
      last: source.rows[3],
      center: source.rows[2],
    });

    scroller.gesture(20);
    await settle();

    expect(rendered.component.handle()?.viewportRows?.first).toBe(source.rows[1]);
  });

  test("controller viewportRows is null before the viewport is resolved", () => {
    const scroller = createScroller(120);
    const rendered = render(Harness, { scroller: scroller.element, listDir: "forward" });

    expect(rendered.component.handle()?.viewportRows).toBeNull();
  });

  test("controller viewportRows is null while a permalink landing is veiled", async () => {
    const source = sourceOf(60);
    serveFrom(source);
    const scroller = createScroller(120);
    scroller.setScrollHeight(60 * ROW_HEIGHT);

    const rendered = render(Harness, {
      scroller: scroller.element,
      count: 60,
      pageSize: 50,
      listDir: "forward",
      permalinkID: "r30",
    });
    await Promise.resolve();
    flushSync();

    expect(rendered.component.handle()?.viewportRows).toBeNull();
  });

  test("renders the sizer canvas and absolutely positioned keyed row wrappers", async () => {
    const source = sourceOf(60);
    serveFrom(source);
    const scroller = createScroller(600);
    scroller.setScrollHeight(60 * ROW_HEIGHT);

    const { container } = render(Harness, {
      scroller: scroller.element,
      count: 60,
      listDir: "forward",
    });
    await settle();

    const sizer = container.querySelector("[data-virtual-sizer]") as HTMLElement;
    expect(sizer).not.toBeNull();
    expect(sizer.className).toContain("harness-tiles");
    expect(sizer.style.position).toBe("relative");
    expect(sizer.style.height).toBe(`${60 * ROW_HEIGHT}px`);

    const first = container.querySelector('[data-vrow-index="0"]') as HTMLElement;
    expect(first).not.toBeNull();
    expect(first.dataset.vrowKey).toBe("r0");
    expect(first.style.position).toBe("absolute");
    expect(first.style.top).toBe("0px");
    expect(first.querySelector('[data-testid="row-r0"]')).not.toBeNull();

    const second = container.querySelector('[data-vrow-index="1"]') as HTMLElement;
    expect(second.style.top).toBe(`${ROW_HEIGHT}px`);
    expect(container.querySelector('[data-testid="row-r50"]')).toBeNull();
  });

  test("stamps data-permalink-target on the matching row wrapper only", async () => {
    const source = sourceOf(30);
    serveFrom(source);
    const scroller = createScroller(600);
    scroller.setScrollHeight(30 * ROW_HEIGHT);

    const { container } = render(Harness, {
      scroller: scroller.element,
      count: 30,
      permalinkID: "r3",
      listDir: "forward",
    });
    await settle();

    const target = container.querySelectorAll("[data-permalink-target]");
    expect(target).toHaveLength(1);
    expect((target[0] as HTMLElement).dataset.vrowKey).toBe("r3");
  });

  test("context providers are reachable from row content under the old string keys", async () => {
    const source = sourceOf(20);
    serveFrom(source);
    const scroller = createScroller(600);
    scroller.setScrollHeight(20 * ROW_HEIGHT);

    const { getByTestId } = render(Harness, {
      scroller: scroller.element,
      count: 20,
      listDir: "forward",
    });
    await settle();

    const probe = getByTestId("context-probe");
    expect(probe.dataset.hover).toBe("true");
    expect(probe.dataset.upgrades).toBe("true");
    expect(probe.dataset.visibility).toBe("true");
  });

  test("sets overflow-anchor none on the app-owned scroller and restores it on unmount", async () => {
    const source = sourceOf(20);
    serveFrom(source);
    const scroller = createScroller(600);

    const { unmount } = render(Harness, {
      scroller: scroller.element,
      count: 20,
      listDir: "forward",
    });
    await settle();

    expect(scroller.element.style.overflowAnchor).toBe("none");

    unmount();

    expect(scroller.element.style.overflowAnchor).toBe("");
  });
});

describe("ZeroVirtualList branch precedence", () => {
  test("the initial list skeleton waits 300 ms", () => {
    vi.useFakeTimers();
    const scroller = createScroller(600);
    const { queryByTestId } = render(Harness, { scroller: scroller.element, listDir: "forward" });
    flushSync();

    vi.advanceTimersByTime(299);
    flushSync();

    expect(queryByTestId("list-skeleton")).toBeNull();
    expect(queryByTestId("empty")).toBeNull();

    vi.advanceTimersByTime(1);
    flushSync();

    expect(queryByTestId("list-skeleton")).not.toBeNull();
    vi.useRealTimers();
  });

  test("a proven-empty list renders the empty snippet without a skeleton", async () => {
    zeroQueryMock.autoServe = () => [];
    const scroller = createScroller(600);

    const { queryByTestId } = render(Harness, { scroller: scroller.element });
    await settle();

    expect(queryByTestId("empty")).not.toBeNull();
    expect(queryByTestId("list-skeleton")).toBeNull();
  });

  test("an erroring window renders the error snippet while no rows exist", async () => {
    const scroller = createScroller(600);
    const { queryByTestId } = render(Harness, {
      scroller: scroller.element,
      count: 100,
      listDir: "forward",
    });
    await settle();

    zeroQueryMock.fail(initialPageKey());
    await settle();

    expect(queryByTestId("query-error")).not.toBeNull();
    expect(queryByTestId("empty")).toBeNull();
  });

  test("a missing permalink target banners above a normally loaded list", async () => {
    const source = sourceOf(30);
    serveFrom(source);
    const scroller = createScroller(600);
    scroller.setScrollHeight(30 * ROW_HEIGHT);

    const { container, queryByTestId } = render(Harness, {
      scroller: scroller.element,
      count: 30,
      permalinkID: "gone",
      listDir: "forward",
    });
    await settle();

    expect(queryByTestId("permalink-not-found")).not.toBeNull();
    expect(container.querySelector("[data-virtual-sizer]")).not.toBeNull();
    expect(container.querySelectorAll("[data-permalink-target]")).toHaveLength(0);
    expect(scroller.element.scrollTop).toBe(0);
  });

  test("an empty list holds off the empty snippet while a permalink is pending", async () => {
    const scroller = createScroller(600);
    zeroQueryMock.autoServe = (marker: MockQueryMarker) =>
      marker.dir === "single" ? undefined : [];

    const { queryByTestId } = render(Harness, {
      scroller: scroller.element,
      permalinkID: "gone",
      listDir: "forward",
    });
    await settle();

    expect(queryByTestId("empty")).toBeNull();
    expect(queryByTestId("permalink-not-found")).toBeNull();

    zeroQueryMock.complete(singleKey("gone"), null);
    await settle();

    expect(queryByTestId("permalink-not-found")).not.toBeNull();
    expect(queryByTestId("empty")).not.toBeNull();
  });

  test("rows plus a failing extension keep the canvas and append the error snippet", async () => {
    const source = sourceOf(100);
    serveInitialOnly(source);
    const scroller = createScroller(600);
    scroller.setScrollHeight(100 * ROW_HEIGHT);

    const { container, queryByTestId } = render(Harness, {
      scroller: scroller.element,
      count: 100,
      listDir: "forward",
    });
    await settle();

    zeroQueryMock.fail(
      pageKey("page", { dir: "forward", limit: 10, start: { id: "r9", createdAt: 1_009_000 } }),
    );
    await settle();

    expect(container.querySelector("[data-virtual-sizer]")).not.toBeNull();
    expect(queryByTestId("query-error")).not.toBeNull();
  });
});

describe("ZeroVirtualList row states", () => {
  test("tri-state neighbours distinguish proven edges from unloaded windows", async () => {
    const source = sourceOf(100);
    serveInitialOnly(source);
    const scroller = createScroller(600);
    scroller.setScrollHeight(100 * ROW_HEIGHT);

    const { getByTestId } = render(Harness, {
      scroller: scroller.element,
      count: 100,
      listDir: "forward",
    });
    await settle();

    expect(getByTestId("row-r0").dataset.prev).toBe("edge");
    expect(getByTestId("row-r0").dataset.next).toBe("row");
    expect(getByTestId("row-r9").dataset.prev).toBe("row");
    expect(getByTestId("row-r9").dataset.next).toBe("unknown");
  });

  test("a fully proven list exposes undefined neighbours at both ends", async () => {
    const source = sourceOf(20);
    serveFrom(source);
    const scroller = createScroller(600);
    scroller.setScrollHeight(20 * ROW_HEIGHT);

    const { getByTestId } = render(Harness, {
      scroller: scroller.element,
      count: 20,
      listDir: "forward",
    });
    await settle();

    expect(getByTestId("row-r0").dataset.prev).toBe("edge");
    expect(getByTestId("row-r19").dataset.next).toBe("edge");
  });

  test("mounted rows are always real and never render placeholder wrappers", async () => {
    const source = sourceOf(100);
    serveInitialOnly(source);
    const scroller = createScroller(600);
    scroller.setScrollHeight(100 * ROW_HEIGHT);

    const { container } = render(Harness, {
      scroller: scroller.element,
      count: 100,
      listDir: "forward",
    });
    await settle();

    expect(container.querySelectorAll("[data-zero-virtual-placeholder]")).toHaveLength(0);

    const wrappers = [...container.querySelectorAll("[data-vrow-key]")];
    expect(wrappers.length).toBeGreaterThan(0);
    for (const wrapper of wrappers) {
      expect(wrapper.querySelector("[data-testid^='row-']")).not.toBeNull();
    }
  });
});

describe("ZeroVirtualList epochs and queries", () => {
  test("defaults listDir to backward, flipping the initial forward page", async () => {
    const calls: Array<{ dir: string }> = [];
    const scroller = createScroller(600);
    render(Harness, {
      scroller: scroller.element,
      count: 20,
      listDir: undefined,
      onPageQuery: (page) => calls.push(page),
    });
    await settle();

    expect(calls[0]?.dir).toBe("backward");
  });

  test("a listContextParams change recreates the epoch and refetches from scratch", async () => {
    const source = sourceOf(20);
    serveFrom(source);
    const calls: Array<{ start: unknown }> = [];
    const scroller = createScroller(600);
    scroller.setScrollHeight(20 * ROW_HEIGHT);

    const rendered = render(Harness, {
      scroller: scroller.element,
      count: 20,
      listDir: "forward",
      listContextParams: { list: "a" },
      onPageQuery: (page) => calls.push(page),
    });
    await settle();

    const firstController = rendered.component.handle();
    expect(firstController).toBeDefined();
    const initialCalls = calls.filter((call) => call.start === null).length;

    await rendered.rerender({ listContextParams: { list: "b" } });
    await settle();

    expect(rendered.component.handle()).not.toBe(firstController);
    expect(calls.filter((call) => call.start === null).length).toBeGreaterThan(initialCalls);
    expect(rendered.component.handle()?.loadedRows[0]).toEqual(source.rows[0]);
  });

  test("live updates to a completed window republish rows in place", async () => {
    const source = sourceOf(20);
    serveFrom(source);
    const scroller = createScroller(600);
    scroller.setScrollHeight(20 * ROW_HEIGHT);

    const rendered = render(Harness, { scroller: scroller.element, count: 20, listDir: "forward" });
    await settle();

    const edited: Row = { ...source.rows[5], kind: "edited" };
    zeroQueryMock.complete(initialPageKey(), [
      ...source.rows.slice(0, 5),
      edited,
      ...source.rows.slice(6, 10),
    ]);
    await settle();

    expect(rendered.component.handle()?.loadedRows[5]).toEqual(edited);
  });

  test("a live head insert on a completed window splices the new row into the list", async () => {
    const source = sourceOf(20);
    serveFrom(source);
    const scroller = createScroller(600);
    scroller.setScrollHeight(20 * ROW_HEIGHT);

    const rendered = render(Harness, { scroller: scroller.element, count: 20, listDir: "forward" });
    await settle();

    const fresh: Row = { id: "rNew", createdAt: BASE_MS - STEP_MS, kind: "fresh" };
    zeroQueryMock.complete(initialPageKey(), [fresh, ...source.rows.slice(0, 9)]);
    await settle();

    const handle = rendered.component.handle();
    expect(handle?.total).toBe(21);
    expect(handle?.loadedRows[0]).toEqual(fresh);

    const wrapper = rendered.container.querySelector('[data-vrow-key="rNew"]') as HTMLElement;
    expect(wrapper.dataset.vrowIndex).toBe("0");
    expect(rendered.getByTestId("row-r0").parentElement?.dataset.vrowIndex).toBe("1");
  });
});

describe("ZeroVirtualList park and row-sync liveness", () => {
  test("a cold permalink publishes only after both destination pages complete", async () => {
    const source = sourceOf(100);
    zeroQueryMock.autoServe = (marker: MockQueryMarker) => {
      if (marker.dir !== "single") return undefined;

      const { id } = marker.start as { id: string };
      return source.rows.find((row) => row.id === id) ?? null;
    };
    const scroller = createScroller(600);
    scroller.setScrollHeight(100 * ROW_HEIGHT);
    const parked: unknown[] = [];
    scroller.element.addEventListener("virt:park", (event) => {
      if (event instanceof CustomEvent) parked.push(event.detail);
    });

    const rendered = render(Harness, {
      scroller: scroller.element,
      count: 100,
      permalinkID: "r30",
      listDir: "forward",
    });
    await settle();

    const before = rendered.component.handle();
    expect(before?.loadedRows).toEqual([]);
    const anchor = source.rows[30] as Row;
    const cursor = { id: anchor.id, createdAt: anchor.createdAt };
    zeroQueryMock.complete(
      pageKey("page", { dir: "backward", limit: 5, start: cursor }),
      source.page({ dir: "backward", limit: 5, start: cursor }),
    );
    await settle();
    expect(rendered.component.handle()?.loadedRows).toEqual([]);
    zeroQueryMock.complete(
      pageKey("page", { dir: "forward", limit: 5, start: cursor }),
      source.page({ dir: "forward", limit: 5, start: cursor }),
    );
    await settle();
    expect(rendered.component.handle()?.loadedRows).toHaveLength(11);
    expect(rendered.component.handle()?.loadedRows).toContainEqual(anchor);
    expect(rendered.component.handle()?.provenStart).toBe(false);
  });

  test("removing the composer-held row falls back cleanly", async () => {
    const source = sourceOf(20);
    serveFrom(source);
    const scroller = createScroller(600);
    scroller.setScrollHeight(20 * ROW_HEIGHT);

    const rendered = render(Harness, {
      scroller: scroller.element,
      count: 20,
      listDir: "forward",
      overlayEnabled: true,
      overlayTrackedKey: "r5",
    });
    await settle();

    const release = rendered.component.overlayHold("r5");
    await settle();

    source.rows.splice(5, 1);
    rendered.component.handle()?.remove(["r5"]);
    await settle();

    const handle = rendered.component.handle();
    expect(handle?.loadedRows.some((row) => row.id === "r5")).toBe(false);
    expect(rendered.component.overlayGeometry()?.topOf("r5")).toBeNull();
    expect(rendered.container.querySelector('[data-vrow-key="r6"]')).not.toBeNull();
    release?.();
  });

  test("skips remeasure while a row's index and key stamps disagree", async () => {
    const source = sourceOf(20);
    serveFrom(source);
    const scroller = createScroller(600);
    scroller.setScrollHeight(20 * ROW_HEIGHT);

    const rendered = render(Harness, {
      scroller: scroller.element,
      count: 20,
      listDir: "forward",
      overlayEnabled: true,
    });
    await settle();

    const rowThree = rendered.container.querySelector('[data-vrow-key="r3"]') as HTMLElement;
    fireResize(rowThree, 48);
    flushSync();

    const rowFour = () => rendered.container.querySelector('[data-vrow-key="r4"]') as HTMLElement;
    const shiftedTop = rowFour().style.top;
    expect(shiftedTop).toBe(`${3 * ROW_HEIGHT + 48}px`);

    rowThree.dataset.vrowIndex = "7";
    rendered.component.rowRemeasure(rowThree);
    await settle();

    expect(rowFour().style.top).toBe(shiftedTop);

    rowThree.dataset.vrowIndex = "3";
    rendered.component.rowRemeasure(rowThree);
    await settle();

    expect(rowFour().style.top).toBe(`${4 * ROW_HEIGHT}px`);
  });
});

describe("ZeroVirtualList overlay layer", () => {
  const renderOverlayHarness = async (options?: { rowCount?: number; viewportHeight?: number }) => {
    const rowCount = options?.rowCount ?? 20;
    const source = sourceOf(rowCount);
    serveFrom(source);
    const scroller = createScroller(options?.viewportHeight ?? 600);
    scroller.setScrollHeight(rowCount * ROW_HEIGHT);

    const rendered = render(Harness, {
      scroller: scroller.element,
      count: rowCount,
      listDir: "forward" as const,
      overlayEnabled: true,
    });
    await settle();
    return rendered;
  };

  test("renders the overlay layer as the sizer's last child with the contract styles", async () => {
    const { container } = await renderOverlayHarness();

    const sizer = container.querySelector("[data-virtual-sizer]") as HTMLElement;
    const layer = container.querySelector("[data-virtual-overlay]") as HTMLElement;
    expect(layer).not.toBeNull();
    expect(layer.parentElement).toBe(sizer);
    expect(sizer.lastElementChild).toBe(layer);
    expect(layer.style.position).toBe("absolute");
    expect(layer.style.top).toBe("0px");
    expect(layer.style.left).toBe("0px");
    expect(layer.style.right).toBe("0px");
    expect(layer.style.bottom).toBe("0px");
    expect(layer.style.zIndex).toBe("2");
    expect(layer.style.pointerEvents).toBe("none");
    expect(layer.style.visibility).toBe("");
  });

  test("topOf and sizeOf mirror the rendered row geometry", async () => {
    const rendered = await renderOverlayHarness();

    const probe = rendered.getByTestId("overlay-probe");
    const rowOne = rendered.container.querySelector('[data-vrow-key="r1"]') as HTMLElement;
    expect(probe.style.top).toBe(rowOne.style.top);
    expect(probe.style.height).toBe(`${ROW_HEIGHT}px`);

    const geometry = rendered.component.overlayGeometry();
    expect(geometry?.topOf("r0")).toBe(0);
    expect(geometry?.sizeOf("r0")).toBe(ROW_HEIGHT);
  });

  test("a row resize above shifts the tracked probe in the same flush as the rows", async () => {
    const rendered = await renderOverlayHarness();

    const rowZero = rendered.container.querySelector('[data-vrow-index="0"]') as HTMLElement;
    fireResize(rowZero, 48);
    flushSync();

    const rowOne = rendered.container.querySelector('[data-vrow-key="r1"]') as HTMLElement;
    expect(rowOne.style.top).toBe("48px");
    expect(rendered.getByTestId("overlay-probe").style.top).toBe("48px");
  });

  test("geometry returns null off-window and resolves while the key is anchor-held", async () => {
    const rendered = await renderOverlayHarness({ rowCount: 60, viewportHeight: 120 });

    const handle = rendered.component.handle();
    const loadedRows = handle?.loadedRows ?? [];
    const lastLoaded = loadedRows[loadedRows.length - 1] as Row;
    const lastIndex = loadedRows.length - 1;
    expect(rendered.container.querySelector(`[data-vrow-key="${lastLoaded.id}"]`)).toBeNull();

    const geometry = rendered.component.overlayGeometry();
    expect(geometry?.topOf(lastLoaded.id)).toBeNull();

    const release = rendered.component.overlayHold(lastLoaded.id);
    await settle();

    expect(geometry?.topOf(lastLoaded.id)).toBe(lastIndex * ROW_HEIGHT);
    expect(rendered.container.querySelector(`[data-vrow-key="${lastLoaded.id}"]`)).not.toBeNull();
    release?.();
  });

  test("overlay content resolves the list's composer anchor context", async () => {
    const rendered = await renderOverlayHarness();

    expect(rendered.getByTestId("overlay-context-probe").dataset.anchor).toBe("true");
  });

  test("a proven-empty list renders no overlay layer", async () => {
    const source = sourceOf(0);
    serveFrom(source);
    const scroller = createScroller(600);

    const rendered = render(Harness, {
      scroller: scroller.element,
      count: 0,
      listDir: "forward",
      overlayEnabled: true,
    });
    await settle();

    expect(rendered.queryByTestId("empty")).not.toBeNull();
    expect(rendered.container.querySelector("[data-virtual-overlay]")).toBeNull();
  });
});
