import type { GateFlushContext } from "./gestureGate";
import { flushSync } from "svelte";
import { describe, expect, test, vi } from "vitest";
import {
  baseOptions,
  createDom,
  createRow,
  firePointerDown,
  firePointerUp,
  fireResize,
  fireScrollEnd,
  fireTouchEnd,
  fireTouchStart,
  fireWheel,
  gestureScroll,
  type HarnessDom,
  mountAdapter,
} from "#__test__/harness.svelte";
import { createScrollControl, type ScrollControlOptions } from "./scrollControl";
import { recordedScrollTo } from "./scrollWriteLedger";

function mountList(dom: HarnessDom, getKeys: () => string[]) {
  return mountAdapter(dom, () => {
    const snapshot = getKeys();
    return {
      ...baseOptions(dom),
      count: snapshot.length,
      initialOffset: 600,
      getItemKey: (index: number) => snapshot[index] ?? index,
    };
  });
}

type ControlOverrides = Partial<ScrollControlOptions> & Pick<ScrollControlOptions, "ledger">;

function createControl(overrides: ControlOverrides) {
  return createScrollControl({
    applyCorrection: () => {},
    flushGesture: () => {},
    ...overrides,
  });
}

describe("scrollControl", () => {
  test("a track drag freezes writes and releases into one recomputed anchor flush", () => {
    const dom = createDom();
    let keys = $state(Array.from({ length: 60 }, (_, index) => `base${index}`));
    const mounted = mountList(dom, () => keys);
    dom.deliverScroll();

    const offset = dom.element.scrollTop;
    const anchorItem = mounted.adapter.items.find((item) => item.end > offset);
    if (anchorItem === undefined) throw new Error("no anchor candidate");

    const anchor = { key: String(anchorItem.key), delta: offset - anchorItem.start };
    const control = createControl({
      ledger: mounted.adapter.ledger,
      flushGesture: () => {
        const index = keys.indexOf(anchor.key);
        const start = mounted.adapter.startOfIndex(index);
        if (start === null) throw new Error("anchor unresolved");

        recordedScrollTo({
          ledger: mounted.adapter.ledger,
          element: dom.element,
          target: start + anchor.delta,
        });
      },
    });
    const detach = control.attach(dom.element);

    firePointerDown(dom.element, 310);

    expect(control.ownership.freezeTotal).toBe(true);
    expect(control.gate.held).toBe(true);

    const writesBefore = dom.writes.length;
    // svelte-ignore state_referenced_locally
    keys = ["p0", "p1", "p2", ...keys];
    flushSync();
    control.invariantWrite("prependShift", 37);

    expect(dom.writes.length).toBe(writesBefore);
    expect(control.gate.pendingReasons).toEqual(["prependShift"]);

    firePointerUp(dom.element);

    expect(dom.writes.length).toBe(writesBefore + 1);
    expect(dom.element.scrollTop).toBe(660);
    expect(control.ownership.state).toEqual({ kind: "userIdle" });

    dom.deliverScroll(true);
    flushSync();

    expect(mounted.adapter.isScrolling).toBe(false);
    expect(control.ownership.state).toEqual({ kind: "userIdle" });
    detach();
    mounted.dispose();
  });

  test("touch momentum defers corrections and flushes once at settle", () => {
    vi.useFakeTimers();
    try {
      const dom = createDom();
      const mounted = mountAdapter(dom, () => ({ ...baseOptions(dom), initialOffset: 600 }));
      dom.deliverScroll();

      const flushes: GateFlushContext[] = [];
      const control = createControl({
        ledger: mounted.adapter.ledger,
        applyCorrection: () => {
          throw new Error("corrections must defer during momentum");
        },
        flushGesture: (context) => flushes.push(context),
      });
      const detach = control.attach(dom.element);

      fireTouchStart(dom.element);
      gestureScroll(dom, 560);

      expect(control.ownership.state).toEqual({
        kind: "userScrolling",
        input: "touch",
        momentum: false,
      });

      fireTouchEnd(dom.element);

      expect(control.sensors.momentum).toBe(true);

      gestureScroll(dom, 520);
      control.invariantWrite("measureShift", 24);
      control.invariantWrite("measureShift", -6);

      expect(flushes).toEqual([]);
      expect(control.ownership.state).toEqual({
        kind: "userScrolling",
        input: "touch",
        momentum: true,
      });

      vi.advanceTimersByTime(150);

      expect(flushes).toEqual([{ reasons: ["measureShift", "measureShift"], totalDelta: 18 }]);
      expect(control.sensors.settled).toBe(true);
      expect(control.ownership.state).toEqual({ kind: "userIdle" });
      detach();
      mounted.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  test("a user scroll classified by the ledger preempts the prog owner and aborts its landing", () => {
    const dom = createDom();
    const mounted = mountAdapter(dom, () => ({ ...baseOptions(dom), initialOffset: 600 }));
    dom.deliverScroll();

    const control = createControl({ ledger: mounted.adapter.ledger });
    const detach = control.attach(dom.element);
    const aborted: string[] = [];

    expect(control.ownership.acquire("jump", { abort: () => aborted.push("jump") })).toBe(true);
    expect(
      control.intentWrite("jump", () => {
        mounted.adapter.ledger.record(500);
        dom.element.scrollTo({ top: 500 });
      }),
    ).toBe(true);

    dom.deliverScroll(true);

    expect(control.ownership.ownedBy("jump")).toBe(true);
    expect(aborted).toEqual([]);

    gestureScroll(dom, 480);

    expect(aborted).toEqual(["jump"]);
    expect(control.ownership.state).toEqual({
      kind: "userScrolling",
      input: "wheel",
      momentum: false,
    });
    expect(control.intentWrite("jump", () => dom.element.scrollTo({ top: 0 }))).toBe(false);
    detach();
    mounted.dispose();
  });

  test("followEnd acquires only at idle within slack: at mount and at settle", () => {
    const dom = createDom();
    const mounted = mountAdapter(dom, () => ({ ...baseOptions(dom), initialOffset: 500 }));
    dom.deliverScroll();

    const slack = { nearEnd: true };
    const control = createControl({
      ledger: mounted.adapter.ledger,
      isWithinEndSlack: () => slack.nearEnd,
    });
    const detach = control.attach(dom.element);

    expect(control.ownership.acquire("followEnd")).toBe(true);

    control.ownership.release("followEnd");
    slack.nearEnd = false;
    fireWheel(dom.element);
    gestureScroll(dom, 540);
    fireScrollEnd(dom.element);

    expect(control.ownership.acquire("followEnd")).toBe(false);

    fireWheel(dom.element);
    gestureScroll(dom, 590);

    expect(control.ownership.acquire("followEnd")).toBe(false);

    slack.nearEnd = true;

    expect(control.ownership.acquire("followEnd")).toBe(false);

    fireScrollEnd(dom.element);

    expect(control.sensors.settled).toBe(true);
    expect(control.ownership.acquire("followEnd")).toBe(true);

    control.ownership.release("followEnd");
    detach();
    mounted.dispose();
  });

  test("a core resize compensation during a hold is captured, not written", () => {
    const dom = createDom();
    const mounted = mountAdapter(dom, () => ({ ...baseOptions(dom), initialOffset: 600 }));
    dom.deliverScroll();

    const flushes: GateFlushContext[] = [];
    const control = createControl({
      ledger: mounted.adapter.ledger,
      flushGesture: (context) => flushes.push(context),
    });
    const detach = control.attach(dom.element);

    const row = createRow(dom, 20, 20);
    mounted.adapter.measureElement(row.node);
    flushSync();

    firePointerDown(dom.element, 310);
    const writesBefore = dom.writes.length;
    row.size.height = 52;
    fireResize(row.node, 52);

    expect(dom.writes.length).toBe(writesBefore);
    expect(control.gate.pendingReasons).toEqual(["coreAdjustment"]);

    firePointerUp(dom.element);

    expect(flushes).toEqual([{ reasons: ["coreAdjustment"], totalDelta: 32 }]);
    expect(dom.writes.length).toBe(writesBefore);
    detach();
    mounted.dispose();
  });

  test("a correction frame scheduled before a touch hold diverts into the gate", () => {
    const dom = createDom();
    const mounted = mountAdapter(dom, () => ({ ...baseOptions(dom), initialOffset: 600 }));
    dom.deliverScroll();

    const frames: Array<() => void> = [];
    const corrections: number[] = [];
    const flushes: GateFlushContext[] = [];
    const control = createControl({
      ledger: mounted.adapter.ledger,
      applyCorrection: (delta) => corrections.push(delta),
      flushGesture: (context) => flushes.push(context),
      schedule: (run) => frames.push(run),
    });
    const detach = control.attach(dom.element);

    control.invariantWrite("measureShift", 24);

    expect(frames.length).toBe(1);

    fireTouchStart(dom.element);
    frames.shift()?.();

    expect(corrections).toEqual([]);
    expect(control.gate.pendingReasons).toEqual(["correction"]);

    fireTouchEnd(dom.element);

    expect(flushes).toEqual([{ reasons: ["correction"], totalDelta: 24 }]);
    expect(corrections).toEqual([]);
    detach();
    mounted.dispose();
  });

  test("a straggler correction still pending at settle folds into the flush", () => {
    const dom = createDom();
    const mounted = mountAdapter(dom, () => ({ ...baseOptions(dom), initialOffset: 600 }));
    dom.deliverScroll();

    const frames: Array<() => void> = [];
    const corrections: number[] = [];
    const flushes: GateFlushContext[] = [];
    const control = createControl({
      ledger: mounted.adapter.ledger,
      applyCorrection: (delta) => corrections.push(delta),
      flushGesture: (context) => flushes.push(context),
      schedule: (run) => frames.push(run),
    });
    const detach = control.attach(dom.element);

    control.invariantWrite("measureShift", 11);
    fireTouchStart(dom.element);
    control.invariantWrite("prependShift", 5);
    fireTouchEnd(dom.element);

    expect(flushes).toEqual([{ reasons: ["prependShift", "correction"], totalDelta: 16 }]);

    frames.shift()?.();

    expect(corrections).toEqual([]);
    detach();
    mounted.dispose();
  });

  test("a track drag that scrolls settles through the quiet timer and only then flushes", () => {
    vi.useFakeTimers();
    try {
      const dom = createDom();
      const mounted = mountAdapter(dom, () => ({ ...baseOptions(dom), initialOffset: 600 }));
      dom.deliverScroll();

      const flushes: GateFlushContext[] = [];
      const control = createControl({
        ledger: mounted.adapter.ledger,
        flushGesture: (context) => flushes.push(context),
      });
      const detach = control.attach(dom.element);

      firePointerDown(dom.element, 310);
      gestureScroll(dom, 560);
      control.invariantWrite("prependShift", 21);
      firePointerUp(dom.element);

      expect(flushes).toEqual([]);
      expect(control.gate.held).toBe(true);
      expect(control.ownership.state).toEqual({
        kind: "userScrolling",
        input: "trackDrag",
        momentum: false,
      });

      vi.advanceTimersByTime(150);

      expect(flushes).toEqual([{ reasons: ["prependShift"], totalDelta: 21 }]);
      expect(control.ownership.state).toEqual({ kind: "userIdle" });
      detach();
      mounted.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  test("an owner writing outside the ledger preempts itself; recordedScrollTo stays owned", () => {
    const dom = createDom();
    const mounted = mountAdapter(dom, () => ({ ...baseOptions(dom), initialOffset: 600 }));
    dom.deliverScroll();

    const control = createControl({ ledger: mounted.adapter.ledger });
    const detach = control.attach(dom.element);
    const aborted: string[] = [];

    control.ownership.acquire("jump", { abort: () => aborted.push("raw") });
    control.intentWrite("jump", () => dom.element.scrollTo({ top: 500 }));
    dom.deliverScroll(true);

    expect(aborted).toEqual(["raw"]);
    expect(control.ownership.state.kind).toBe("userScrolling");

    fireWheel(dom.element);
    gestureScroll(dom, 480);
    fireScrollEnd(dom.element);

    expect(control.ownership.state).toEqual({ kind: "userIdle" });

    control.ownership.acquire("jump", { abort: () => aborted.push("recorded") });
    control.intentWrite("jump", () =>
      recordedScrollTo({ ledger: mounted.adapter.ledger, element: dom.element, target: 440 }),
    );
    dom.deliverScroll(true);

    expect(aborted).toEqual(["raw"]);
    expect(control.ownership.ownedBy("jump")).toBe(true);
    detach();
    mounted.dispose();
  });

  test("detach mid-gesture resets ownership so later acquisition is not stranded", () => {
    const dom = createDom();
    const mounted = mountAdapter(dom, () => ({ ...baseOptions(dom), initialOffset: 600 }));
    dom.deliverScroll();

    const control = createControl({ ledger: mounted.adapter.ledger });
    const detach = control.attach(dom.element);

    fireWheel(dom.element);
    gestureScroll(dom, 560);

    expect(control.ownership.state.kind).toBe("userScrolling");

    detach();

    expect(control.ownership.state).toEqual({ kind: "userIdle" });
    expect(control.ownership.acquire("jump")).toBe(true);

    control.ownership.release("jump");
    mounted.dispose();
  });
});
