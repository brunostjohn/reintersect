import { render } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { createScroller, fireResize, installResizeObserver } from "#__test__/listHarness.svelte";
import { BASE_MS, type Row, STEP_MS, sourceOf } from "#__test__/rowSource";
import {
  activeQueryKeys,
  type MockQueryMarker,
  pageKey,
  zeroQueryMock,
} from "#__test__/zeroQueryMock.svelte";
import SettlingHarness from "./SettlingHarness.test.svelte";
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
  test("return to end temporarily disables native scrolling and restores it", async () => {
    serveFrom(sourceOf(40));
    const scroller = createScroller(120);
    scroller.setScrollHeight(40 * ROW_HEIGHT);
    const rendered = render(Harness, {
      scroller: scroller.element,
      pageSize: 40,
      listDir: "forward",
    });
    await settle();
    scroller.gesture(200);

    vi.useFakeTimers();
    rendered.component.handle()?.scrollToEnd();
    expect(scroller.element.style.overflowY).toBe("hidden");
    expect(scroller.element.scrollTop).toBe(40 * ROW_HEIGHT - 120);

    rendered.component.handle()?.scrollToEnd();
    vi.advanceTimersByTime(150);
    expect(scroller.element.style.overflowY).toBe("");
    rendered.unmount();
    vi.useRealTimers();
  });

  test("includes composer clearance in the list extent and navigation inset", async () => {
    serveFrom(sourceOf(4));
    const scroller = createScroller(120);
    const rendered = render(Harness, { scroller: scroller.element, endInset: 64 });
    await settle();
    const sizer = rendered.container.querySelector<HTMLElement>("[data-virtual-sizer]");
    expect(Number.parseFloat(sizer?.style.height ?? "")).toBe(4 * ROW_HEIGHT + 64);
    expect(rendered.component.handle()?.viewportInsets.bottom).toBe(64);
    rendered.unmount();
  });

  test.each([false, true])(
    "follows from a reactive effect with reduced motion %s",
    async (matches) => {
      vi.useFakeTimers();
      vi.stubGlobal("matchMedia", () => ({ matches }));
      serveFrom(sourceOf(40));
      const scroller = createScroller(120);
      scroller.setScrollHeight(40 * ROW_HEIGHT);
      const rendered = render(Harness, {
        scroller: scroller.element,
        pageSize: 40,
        listDir: "forward",
        viewportInsetBottom: 24,
        followKey: "r20",
      });
      await settle();
      await vi.advanceTimersByTimeAsync(700);
      expect(rendered.component.handle()?.followingKey).toBe("r20");
      expect(scroller.element.scrollTop).toBeCloseTo(21 * ROW_HEIGHT - 120 + 24, 0);
      rendered.unmount();
      vi.unstubAllGlobals();
      vi.useRealTimers();
    },
  );

  test("glides to loaded and incoming follow targets and yields to gestures", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    serveFrom(sourceOf(40));
    const scroller = createScroller(120);
    scroller.setScrollHeight(40 * ROW_HEIGHT);
    const rendered = render(Harness, {
      scroller: scroller.element,
      pageSize: 40,
      listDir: "forward",
      viewportInsetBottom: 24,
    });
    await settle();
    const sizer = rendered.container.querySelector<HTMLElement>("[data-virtual-sizer]");
    if (sizer === null) throw new Error("Missing list sizer");
    sizer.getBoundingClientRect = () => ({ ...rowRect, top: -scroller.element.scrollTop });
    const controller = rendered.component.handle();
    const destination = 21 * ROW_HEIGHT - 120 + 24;
    controller?.followKey("r20");
    await settle();
    expect(scroller.element.scrollTop).toBe(0);
    await vi.advanceTimersByTimeAsync(100);
    expect(scroller.element.scrollTop).toBeGreaterThan(0);
    expect(scroller.element.scrollTop).toBeLessThan(destination);
    const editor = document.createElement("div");
    editor.setAttribute("contenteditable", "true");
    scroller.element.append(editor);
    editor.dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true }));
    editor.dispatchEvent(new TouchEvent("touchstart", { touches: [], bubbles: true }));
    await settle();
    expect(controller?.followingKey).toBe("r20");
    fireResize(scroller.element, 120);
    expect(scroller.element.scrollTop).toBeLessThan(destination);
    await vi.advanceTimersByTimeAsync(600);
    expect(scroller.element.scrollTop).toBeCloseTo(destination, 0);
    expect(controller?.followingKey).toBe("r20");

    controller?.followKey("r21");
    await settle();
    expect(scroller.element.scrollTop).toBeCloseTo(destination, 0);
    await vi.advanceTimersByTimeAsync(32);
    expect(scroller.element.scrollTop).toBeGreaterThan(destination);
    expect(scroller.element.scrollTop).toBeLessThan(22 * ROW_HEIGHT - 120 + 24);
    await vi.advanceTimersByTimeAsync(700);
    expect(scroller.element.scrollTop).toBe(22 * ROW_HEIGHT - 120 + 24);
    controller?.stopFollowing();
    controller?.followKey("r6");
    await vi.advanceTimersByTimeAsync(100);
    scroller.element.dispatchEvent(new TouchEvent("touchstart", { touches: [] }));
    await settle();
    const interrupted = scroller.element.scrollTop;
    expect(controller?.followingKey).toBeNull();
    await vi.advanceTimersByTimeAsync(300);
    expect(scroller.element.scrollTop).toBe(interrupted);

    controller?.followKey("r0");
    await vi.advanceTimersByTimeAsync(700);
    expect(scroller.element.scrollTop).toBeCloseTo(0, 0);
    const button = document.createElement("button");
    scroller.element.append(button);
    button.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    await settle();
    expect(controller?.followingKey).toBe("r0");

    controller?.stopFollowing();
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    controller?.followKey("r6");
    await settle();
    expect(scroller.element.scrollTop).toBe(7 * ROW_HEIGHT - 120 + 24);
    rendered.unmount();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  test.each(["pointerdown", "touchstart", "Enter", " "] as const)(
    "a navigation button keeps the follow anchor after %s until its click interrupts an active glide",
    async (input) => {
      vi.useFakeTimers();
      vi.stubGlobal("matchMedia", () => ({ matches: false }));
      serveFrom(sourceOf(40));
      const scroller = createScroller(120);
      scroller.setScrollHeight(40 * ROW_HEIGHT);
      const rendered = render(Harness, {
        scroller: scroller.element,
        pageSize: 40,
        listDir: "forward",
      });
      await settle();
      const controller = rendered.component.handle();
      const button = document.createElement("button");
      scroller.element.append(button);
      button.onclick = () => {
        const previous = controller?.navigationKey === "r20" ? "r19" : "r0";
        controller?.navigateToKey(previous);
      };
      controller?.followKey("r20");
      await vi.advanceTimersByTimeAsync(100);

      const events = {
        pointerdown: new Event("pointerdown", { bubbles: true }),
        touchstart: new TouchEvent("touchstart", { touches: [], bubbles: true }),
        Enter: new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
        " ": new KeyboardEvent("keydown", { key: " ", bubbles: true }),
      };
      button.dispatchEvent(events[input]);
      await settle();
      expect(controller?.navigationKey).toBe("r20");
      button.click();
      await settle();

      expect(controller?.navigationKey).toBe("r19");
      expect(controller?.followingKey).toBeNull();
      rendered.unmount();
      vi.unstubAllGlobals();
      vi.useRealTimers();
    },
  );

  test("drag-selecting reply text releases following before native autoscroll", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    serveFrom(sourceOf(40));
    const scroller = createScroller(120);
    scroller.setScrollHeight(40 * ROW_HEIGHT);
    const rendered = render(Harness, {
      scroller: scroller.element,
      pageSize: 40,
      listDir: "forward",
    });
    await settle();
    const controller = rendered.component.handle();
    controller?.followKey("r20");
    await settle();

    const text = document.createElement("span");
    text.textContent = "selectable reply text";
    scroller.element.append(text);
    text.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, buttons: 1 }));
    const selection = document.getSelection();
    const range = document.createRange();
    range.selectNodeContents(text);
    selection?.removeAllRanges();
    selection?.addRange(range);
    document.dispatchEvent(new Event("selectionchange"));
    expect(controller?.followingKey).toBeNull();

    scroller.element.scrollTop = 100;
    scroller.element.dispatchEvent(new Event("scroll"));
    await settle();
    fireResize(scroller.element, 120);
    await settle();
    expect(scroller.element.scrollTop).toBe(100);
    document.dispatchEvent(new Event("pointerup"));
    selection?.removeAllRanges();
    rendered.unmount();
    vi.unstubAllGlobals();
  });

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

  test("native end clamps preserve navigation without an active row follow", async () => {
    serveFrom(sourceOf(40));
    const scroller = createScroller(120);
    scroller.setScrollHeight(40 * ROW_HEIGHT);
    const rendered = render(Harness, {
      scroller: scroller.element,
      pageSize: 40,
      listDir: "forward",
    });
    await settle();
    const controller = rendered.component.handle();
    scroller.gesture(800);
    await settle();
    const revision = controller?.navigationInteraction ?? 0;

    scroller.setScrollHeight(600);
    scroller.element.scrollTop = 480;
    scroller.element.dispatchEvent(new Event("scroll"));
    await settle();
    expect(controller?.navigationInteraction).toBe(revision);

    scroller.gesture(460);
    await settle();
    expect(controller?.navigationInteraction).toBe(revision + 1);
    rendered.unmount();
  });

  test("following aligns an interior row above the composer and tracks inset changes until scrolling", async () => {
    serveFrom(sourceOf(40));
    const scroller = createScroller(120);
    scroller.setScrollHeight(40 * ROW_HEIGHT);
    const rendered = render(Harness, {
      scroller: scroller.element,
      pageSize: 40,
      listDir: "forward",
      viewportInsetBottom: 24,
    });
    await settle();
    const sizer = rendered.container.querySelector<HTMLElement>("[data-virtual-sizer]");
    if (sizer === null) throw new Error("Missing list sizer");
    sizer.getBoundingClientRect = () => ({ ...rowRect, top: -scroller.element.scrollTop });
    const controller = rendered.component.handle();
    controller?.followKey("r6");
    await settle();

    expect(controller?.followingKey).toBe("r6");
    expect(scroller.element.scrollTop).toBe(7 * ROW_HEIGHT - 120 + 24);
    expect(rendered.container.querySelector("[data-navigation-target]")).toBeNull();
    await rendered.rerender({ viewportInsetBottom: 48 });
    await settle();
    expect(scroller.element.scrollTop).toBe(7 * ROW_HEIGHT - 120 + 48);
    const followedRow = rendered.container.querySelector<HTMLElement>('[data-vrow-key="r6"]');
    if (followedRow === null) throw new Error("Missing followed row");
    fireResize(followedRow, ROW_HEIGHT * 3);
    await settle();
    expect(scroller.element.scrollTop).toBe(9 * ROW_HEIGHT - 120 + 48);
    expect(controller?.followingKey).toBe("r6");
    Object.defineProperty(scroller.element, "clientHeight", { get: () => 100 });
    fireResize(scroller.element, 100);
    await settle();
    expect(scroller.element.scrollTop).toBe(9 * ROW_HEIGHT - 100 + 48);
    scroller.gesture(20);
    await settle();
    expect(controller?.followingKey).toBeNull();
    await rendered.rerender({ viewportInsetBottom: 72 });
    await settle();
    expect(scroller.element.scrollTop).toBe(20);
    rendered.unmount();
  });

  test("following owns alignment when a live splice inserts inside the visible thread", async () => {
    const source = sourceOf(40);
    serveFrom(source);
    const scroller = createScroller(120);
    scroller.setScrollHeight(41 * ROW_HEIGHT);
    const rendered = render(Harness, {
      scroller: scroller.element,
      pageSize: 40,
      listDir: "forward",
      viewportInsetBottom: 24,
    });
    await settle();
    const sizer = rendered.container.querySelector<HTMLElement>("[data-virtual-sizer]");
    if (sizer === null) throw new Error("Missing list sizer");
    sizer.getBoundingClientRect = () => ({ ...rowRect, top: -scroller.element.scrollTop });
    const controller = rendered.component.handle();
    controller?.followKey("r20");
    await settle();
    expect(scroller.element.scrollTop).toBe(21 * ROW_HEIGHT - 120 + 24);

    scroller.writes.length = 0;
    const fresh: Row = { id: "rNew", createdAt: source.rows[20].createdAt - 1, kind: "fresh" };
    zeroQueryMock.complete(initialPageKey(40), [
      ...source.rows.slice(0, 20),
      fresh,
      ...source.rows.slice(20, 39),
    ]);
    await settle();
    expect(controller?.loadedRows.find((row) => row.id === "rNew")).toBeDefined();
    expect(controller?.followingKey).toBe("r20");
    expect(scroller.element.scrollTop).toBe(22 * ROW_HEIGHT - 120 + 24);
    expect(scroller.writes.map((write) => write.applied)).toEqual([22 * ROW_HEIGHT - 120 + 24]);
    rendered.unmount();
  });

  test.each(["before-resize", "after-resize", "regrowth-before-scroll"])(
    "following survives a native end clamp when its scroll event arrives %s",
    async (eventOrder) => {
      serveFrom(sourceOf(40));
      const scroller = createScroller(120);
      scroller.setScrollHeight(40 * ROW_HEIGHT + 72);
      const rendered = render(Harness, {
        scroller: scroller.element,
        pageSize: 40,
        listDir: "forward",
        viewportInsetBottom: 72,
      });
      await settle();
      const sizer = rendered.container.querySelector<HTMLElement>("[data-virtual-sizer]");
      if (sizer === null) throw new Error("Missing list sizer");
      sizer.getBoundingClientRect = () => ({ ...rowRect, top: -scroller.element.scrollTop });
      const controller = rendered.component.handle();
      controller?.followKey("r39");
      await settle();
      expect(scroller.element.scrollTop).toBe(40 * ROW_HEIGHT + 72 - 120);

      scroller.setScrollHeight(40 * ROW_HEIGHT + 24);
      scroller.element.scrollTop = 40 * ROW_HEIGHT + 24 - 120;
      if (eventOrder === "regrowth-before-scroll") {
        scroller.setScrollHeight(40 * ROW_HEIGHT + 48);
        scroller.element.dispatchEvent(new Event("scroll"));
      }
      if (eventOrder === "before-resize") scroller.element.dispatchEvent(new Event("scroll"));
      await rendered.rerender({ viewportInsetBottom: 24 });
      fireResize(scroller.element, 120);
      if (eventOrder === "after-resize") scroller.element.dispatchEvent(new Event("scroll"));
      await settle();
      expect(controller?.followingKey).toBe("r39");
      expect(scroller.element.scrollTop).toBe(40 * ROW_HEIGHT + 24 - 120);
      scroller.setScrollHeight(40 * ROW_HEIGHT + 72);
      await rendered.rerender({ viewportInsetBottom: 72 });
      await settle();
      expect(scroller.element.scrollTop).toBe(40 * ROW_HEIGHT + 72 - 120);
      scroller.gesture(scroller.element.scrollTop - 48);
      await settle();
      expect(controller?.followingKey).toBeNull();
      rendered.unmount();
    },
  );

  test("following stays anchored when content above the list grows after the tail settles", async () => {
    serveFrom(sourceOf(40));
    const scroller = createScroller(120);
    scroller.setScrollHeight(40 * ROW_HEIGHT + 200);
    const article = document.createElement("article");
    scroller.element.append(article);
    const rendered = render(Harness, {
      target: scroller.element,
      props: {
        scroller: scroller.element,
        pageSize: 40,
        listDir: "forward",
        viewportInsetBottom: 24,
      },
    });
    await settle();
    const sizer = scroller.element.querySelector<HTMLElement>("[data-virtual-sizer]");
    if (sizer === null) throw new Error("Missing list sizer");
    const origin = { top: 0 };
    sizer.getBoundingClientRect = () => ({
      ...rowRect,
      top: origin.top - scroller.element.scrollTop,
    });
    const controller = rendered.component.handle();
    controller?.followKey("r20");
    await settle();
    expect(scroller.element.scrollTop).toBe(21 * ROW_HEIGHT - 120 + 24);

    origin.top = 95;
    fireResize(article, 95);
    await settle();
    expect(controller?.followingKey).toBe("r20");
    expect(scroller.element.scrollTop).toBe(21 * ROW_HEIGHT - 120 + 24 + origin.top);
    rendered.unmount();
  });

  test("ensuring a visible reply leaves scroll position unchanged and adds no highlight", async () => {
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
    });
    await settle();
    const initialOffset = scroller.element.scrollTop;
    rendered.component.handle()?.ensureVisible("r1");
    await settle();

    expect(scroller.element.scrollTop).toBe(initialOffset);
    expect(rendered.container.querySelector("[data-navigation-target]")).toBeNull();
    expect(rendered.container.querySelector("[data-permalink-target]")).toBeNull();
    rendered.unmount();
    vi.unstubAllGlobals();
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

  test("navigating to a group head centers the group and top-aligns one taller than the viewport", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    serveFrom(sourceOf(40));
    const scroller = createScroller(120);
    scroller.setScrollHeight(40 * ROW_HEIGHT);
    const groupEnds: Record<string, string> = { r10: "r12", r20: "r29" };
    const rendered = render(Harness, {
      scroller: scroller.element,
      pageSize: 40,
      listDir: "forward",
      groupEndKey: (row: Row) => groupEnds[row.id],
    });
    await settle();
    const sizer = rendered.container.querySelector<HTMLElement>("[data-virtual-sizer]");
    if (sizer === null) throw new Error("Missing list sizer");
    sizer.getBoundingClientRect = () => ({ ...rowRect, top: -scroller.element.scrollTop });
    const controller = rendered.component.handle();

    expect(controller?.spanOf("r20")).toEqual({
      startIndex: 20,
      endIndex: 29,
      start: 20 * ROW_HEIGHT,
      end: 30 * ROW_HEIGHT,
      size: 10 * ROW_HEIGHT,
    });
    expect(controller?.spanOf("r5")?.size).toBe(ROW_HEIGHT);

    controller?.navigateToKey("r10");
    await settle();

    expect(scroller.element.scrollTop).toBe(10 * ROW_HEIGHT - (120 - 3 * ROW_HEIGHT) / 2);

    controller?.navigateToKey("r20");
    await settle();

    expect(scroller.element.scrollTop).toBe(20 * ROW_HEIGHT);
    rendered.unmount();
    vi.unstubAllGlobals();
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

  test("holds row upgrades while an enclosing layout is settling", async () => {
    const source = sourceOf(20);
    serveFrom(source);
    const scroller = createScroller(600);
    scroller.setScrollHeight(20 * ROW_HEIGHT);
    const layout = $state({ settling: true });
    const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

    const { getByTestId } = render(SettlingHarness, {
      settling: () => layout.settling,
      scroller: scroller.element,
      listDir: "forward",
    });
    await settle();
    await nextFrame();
    await nextFrame();

    expect(getByTestId("context-probe").dataset.upgraded).toBe("false");

    layout.settling = false;
    flushSync();
    await nextFrame();
    await nextFrame();

    expect(getByTestId("context-probe").dataset.upgraded).toBe("true");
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
});

describe("ZeroVirtualList pinned rows", () => {
  const renderScrolledAway = async (pins?: () => ReadonlyArray<string> | undefined) => {
    serveFrom(sourceOf(60));
    const scroller = createScroller(120);
    scroller.setScrollHeight(60 * ROW_HEIGHT);
    const rendered = render(Harness, {
      scroller: scroller.element,
      pageSize: 50,
      listDir: "forward",
      pins,
    });
    await settle();
    scroller.gesture(25 * ROW_HEIGHT);
    await settle();
    return { rendered, scroller };
  };

  const renderedKeys = (container: HTMLElement) =>
    [...container.querySelectorAll<HTMLElement>("[data-vrow-key]")].map(
      (wrapper) => wrapper.dataset.vrowKey,
    );

  test("keeps a loaded pinned row mounted at its virtual position after scrolling away", async () => {
    const { rendered } = await renderScrolledAway(() => ["r0"]);
    const pinned = rendered.container.querySelector<HTMLElement>('[data-vrow-key="r0"]');

    expect(pinned).not.toBeNull();
    expect(pinned?.dataset.vrowIndex).toBe("0");
    expect(pinned?.style.top).toBe("0px");
    expect(pinned?.querySelector('[data-testid="row-r0"]')).not.toBeNull();
    expect(rendered.container.querySelector('[data-vrow-key="r1"]')).toBeNull();
    expect(rendered.container.querySelector('[data-vrow-key="r25"]')).not.toBeNull();
    expect(renderedKeys(rendered.container)[0]).toBe("r0");
    rendered.unmount();
  });

  test("unpinning lets the row unmount with the rest of the range", async () => {
    const layout = $state({ pins: ["r0"] as ReadonlyArray<string> });
    const { rendered, scroller } = await renderScrolledAway(() => layout.pins);
    const pinnedKeys = renderedKeys(rendered.container);

    layout.pins = [];
    await settle();

    expect(pinnedKeys[0]).toBe("r0");
    expect({
      scrollTop: scroller.element.scrollTop,
      keys: renderedKeys(rendered.container),
    }).toEqual({ scrollTop: 25 * ROW_HEIGHT, keys: pinnedKeys.slice(1) });
    rendered.unmount();
  });

  test("ignores unloaded pinned keys and never changes the queries the list runs", async () => {
    const unpinned = await renderScrolledAway();
    const defaultKeys = renderedKeys(unpinned.rendered.container);
    const defaultQueries = activeQueryKeys();
    unpinned.rendered.unmount();
    zeroQueryMock.reset();

    const { rendered } = await renderScrolledAway(() => ["missing"]);

    expect(renderedKeys(rendered.container)).toEqual(defaultKeys);
    expect(defaultKeys).not.toContain("r0");
    expect(activeQueryKeys()).toEqual(defaultQueries);
    expect(activeQueryKeys()).not.toContain(singleKey("missing"));
    expect(rendered.component.handle()?.navigationPending).toBe(false);
    expect(rendered.component.handle()?.openingPending).toBe(false);
    rendered.unmount();
    zeroQueryMock.reset();

    const pinned = await renderScrolledAway(() => ["r0"]);

    expect(renderedKeys(pinned.rendered.container)).toEqual(["r0", ...defaultKeys]);
    expect(activeQueryKeys()).toEqual(defaultQueries);
    pinned.rendered.unmount();
  });
});
