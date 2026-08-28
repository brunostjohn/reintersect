import { _resetIOSDetectionForTests } from "@tanstack/virtual-core";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  baseOptions,
  createDom,
  createRow,
  fireDomScroll,
  fireResize,
  fireScrollEnd,
  fireTouchEnd,
  fireTouchStart,
  fireWheel,
  gestureScroll,
  mountAdapter,
  type TestOptions,
} from "#__test__/harness.svelte";

const IOS_PLATFORM = { platform: "MacIntel", maxTouchPoints: 1 };

const stubNavigator = (values: Partial<typeof IOS_PLATFORM>) => {
  for (const [key, value] of Object.entries(values)) {
    Object.defineProperty(navigator, key, { value, configurable: true });
  }
  _resetIOSDetectionForTests();
};

const stationary = (dom: ReturnType<typeof createDom>): TestOptions => ({
  ...baseOptions(dom),
  initialOffset: 600,
  stationaryReader: true,
});

describe("GestureHold", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    stubNavigator(IOS_PLATFORM);
  });

  afterEach(() => {
    stubNavigator({ platform: "", maxTouchPoints: 0 });
    vi.useRealTimers();
  });

  test("an iOS touch absorbs above-fold growth into a content shift and settles with one write", () => {
    const dom = createDom();
    const options = stationary(dom);
    const mounted = mountAdapter(dom, () => options);
    dom.deliverScroll();

    const row = createRow(dom, 10, 20);
    mounted.adapter.measureElement(row.node);
    flushSync();

    fireTouchStart(dom.element);
    gestureScroll(dom, 500);
    flushSync();

    const writesBefore = dom.writes.length;
    row.size.height = 1300;
    fireResize(row.node, 1300);
    flushSync();

    expect(dom.writes.length).toBe(writesBefore);
    expect(mounted.adapter.pendingShift).toBe(1280);
    expect(mounted.adapter.scrollOffset).toBe(1780);
    expect(dom.sizer.style.height).toBe("2280px");
    expect(mounted.adapter.items.some((item) => item.index === 30)).toBe(true);

    fireTouchEnd(dom.element);
    fireDomScroll(dom.element);
    vi.advanceTimersByTime(200);

    expect(dom.writes.slice(writesBefore)).toEqual([
      { top: 1780, applied: 1780, sizerHeight: 2280 },
    ]);
    expect(mounted.adapter.pendingShift).toBe(0);

    const kinds: string[] = [];
    mounted.adapter.ledger.subscribe((kind) => kinds.push(kind));
    dom.deliverScroll(true);
    flushSync();

    expect(kinds).toEqual(["programmatic"]);
    expect(mounted.adapter.scrollOffset).toBe(1780);
    mounted.dispose();
  });

  test("a restore delta captured during the hold joins the shift", () => {
    const dom = createDom();
    const options = stationary(dom);
    const mounted = mountAdapter(dom, () => options);
    dom.deliverScroll();

    fireTouchStart(dom.element);
    gestureScroll(dom, 500);
    flushSync();

    expect(mounted.adapter.ledger.capture(300)).toBe(true);
    expect(mounted.adapter.pendingShift).toBe(300);
    expect(mounted.adapter.scrollOffset).toBe(800);

    fireWheel(dom.element);

    expect(mounted.adapter.pendingShift).toBe(0);
    expect(dom.writes.at(-1)).toEqual({ top: 800, applied: 600, sizerHeight: 1000 });
    expect(mounted.adapter.ledger.capture(300)).toBe(false);
    mounted.dispose();
  });

  test("on iOS a wheel scroll in flight is absorbed too, then settles", () => {
    const dom = createDom();
    const options = stationary(dom);
    const mounted = mountAdapter(dom, () => options);
    dom.deliverScroll();

    const row = createRow(dom, 10, 20);
    mounted.adapter.measureElement(row.node);
    flushSync();

    fireWheel(dom.element);
    gestureScroll(dom, 500);
    flushSync();

    expect(mounted.adapter.isScrolling).toBe(true);

    const writesBefore = dom.writes.length;
    row.size.height = 80;
    fireResize(row.node, 80);

    expect(dom.writes.length).toBe(writesBefore);
    expect(mounted.adapter.pendingShift).toBe(60);
    expect(mounted.adapter.scrollOffset).toBe(560);

    vi.advanceTimersByTime(200);

    expect(dom.writes.slice(writesBefore)).toEqual([{ top: 560, applied: 560, sizerHeight: 1060 }]);
    expect(mounted.adapter.pendingShift).toBe(0);
    mounted.dispose();
  });

  test("a shift absorbed after the sensors settled releases when the core stops scrolling", () => {
    const dom = createDom();
    const options = stationary(dom);
    const mounted = mountAdapter(dom, () => options);
    dom.deliverScroll();

    const row = createRow(dom, 10, 20);
    mounted.adapter.measureElement(row.node);
    flushSync();

    fireWheel(dom.element);
    gestureScroll(dom, 500);
    fireScrollEnd(dom.element);
    flushSync();

    const writesBefore = dom.writes.length;
    row.size.height = 80;
    fireResize(row.node, 80);

    expect(dom.writes.length).toBe(writesBefore);
    expect(mounted.adapter.pendingShift).toBe(60);

    dom.deliverScroll(false);
    flushSync();

    expect(dom.writes.slice(writesBefore)).toEqual([{ top: 560, applied: 560, sizerHeight: 1060 }]);
    expect(mounted.adapter.pendingShift).toBe(0);
    mounted.dispose();
  });

  test("outside iOS a touch never holds", () => {
    stubNavigator({ platform: "", maxTouchPoints: 0 });
    const dom = createDom();
    const options = stationary(dom);
    const mounted = mountAdapter(dom, () => options);
    dom.deliverScroll();

    const row = createRow(dom, 10, 20);
    mounted.adapter.measureElement(row.node);
    flushSync();

    fireTouchStart(dom.element);
    gestureScroll(dom, 500);
    flushSync();

    const writesBefore = dom.writes.length;
    row.size.height = 60;
    fireResize(row.node, 60);

    expect(dom.writes.length).toBe(writesBefore + 1);
    expect(mounted.adapter.pendingShift).toBe(0);
    mounted.dispose();
  });
});
