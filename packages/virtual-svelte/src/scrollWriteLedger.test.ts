import type { Virtualizer } from "@tanstack/virtual-core";
import { describe, expect, test, vi } from "vitest";
import { type ClampedWrite, ledgerScrollIO, ScrollWriteLedger } from "./scrollWriteLedger";

interface ClampingElementOptions {
  top: number;
  max: number;
}

const createClampingScroller = ({ top, max }: ClampingElementOptions) => {
  const state = { top };
  const element = {
    get scrollTop() {
      return state.top;
    },
    scrollHeight: max + 400,
    clientHeight: 400,
    scrollTo({ top: target }: { top: number }) {
      state.top = Math.max(0, Math.min(target, max));
    },
  } as unknown as Element;
  const instance = {
    scrollElement: element,
    isScrolling: false,
    options: { horizontal: false, isRtl: false },
  } as unknown as Virtualizer<Element, Element>;
  return { element, instance, state };
};

const scrollToFn = (
  offset: number,
  options: { adjustments?: number; behavior?: ScrollBehavior },
  instance: Virtualizer<Element, Element>,
) => {
  instance.scrollElement?.scrollTo({ top: offset + (options.adjustments ?? 0) });
};

const createClampingIO = (scroller: ReturnType<typeof createClampingScroller>) => {
  const ledger = new ScrollWriteLedger();
  const onClamp = vi.fn<(clamp: ClampedWrite) => void>();
  const io = ledgerScrollIO<Element, Element>({
    ledger,
    observeElementOffset: () => undefined,
    scrollToFn,
    onClamp,
  });
  const write = (offset: number, options: { adjustments?: number; behavior?: ScrollBehavior }) =>
    io.scrollToFn(offset, options, scroller.instance);
  return { ledger, onClamp, write };
};

describe("ScrollWriteLedger", () => {
  test("classifies read-backs within 1.5px as programmatic and consumes the record", () => {
    const ledger = new ScrollWriteLedger();
    ledger.record(100);

    expect(ledger.classify(100.7)).toBe("programmatic");
    expect(ledger.classify(100.7)).toBe("user");
  });

  test("classifies a rounded-down read-back within tolerance as programmatic", () => {
    const ledger = new ScrollWriteLedger();
    ledger.record(200);

    expect(ledger.classify(198.6)).toBe("programmatic");
  });

  test("a coalesced echo consumes the matched record and every older one", () => {
    const ledger = new ScrollWriteLedger();
    ledger.record(100);
    ledger.record(140);

    expect(ledger.classify(140)).toBe("programmatic");
    expect(ledger.classify(100)).toBe("user");
  });

  test("a moving user event clears pending records so later passes stay user", () => {
    const ledger = new ScrollWriteLedger();
    ledger.record(500);
    ledger.reconcile({ intended: 500, applied: 500, previous: 300 });

    expect(ledger.classify(540)).toBe("user");
    expect(ledger.classify(500)).toBe("user");
  });

  test("a stationary re-emit keeps pending records classifiable", () => {
    const ledger = new ScrollWriteLedger();

    expect(ledger.classify(300)).toBe("user");

    ledger.record(500);

    expect(ledger.classify(300)).toBe("user");
    expect(ledger.classify(500)).toBe("programmatic");
  });

  test("keeps the record when the write applied unclamped", () => {
    const ledger = new ScrollWriteLedger();
    ledger.record(500);
    ledger.reconcile({ intended: 500, applied: 500, previous: 300 });

    expect(ledger.classify(500)).toBe("programmatic");
  });

  test("rewrites a partially clamped record to the applied offset", () => {
    const ledger = new ScrollWriteLedger();
    ledger.record(1000);
    ledger.reconcile({ intended: 1000, applied: 640, previous: 600 });

    expect(ledger.classify(640)).toBe("programmatic");
    expect(ledger.classify(640)).toBe("user");
  });

  test("drops a fully clamped record so later user scrolls near it stay user", () => {
    const ledger = new ScrollWriteLedger();
    ledger.record(1000);
    ledger.reconcile({ intended: 1000, applied: 600, previous: 600 });

    expect(ledger.classify(999.8)).toBe("user");
    expect(ledger.classify(600)).toBe("user");
  });

  test("ignores reconciles for offsets it never recorded", () => {
    const ledger = new ScrollWriteLedger();
    ledger.reconcile({ intended: 555, applied: 555, previous: 0 });

    expect(ledger.classify(555)).toBe("user");
  });

  test("capture defers to the installed hook until uninstalled", () => {
    const ledger = new ScrollWriteLedger();

    expect(ledger.capture(30)).toBe(false);

    const captured: number[] = [];
    const uninstall = ledger.installCapture((delta) => {
      captured.push(delta);
      return true;
    });

    expect(ledger.capture(30)).toBe(true);
    expect(captured).toEqual([30]);

    uninstall();

    expect(ledger.capture(12)).toBe(false);
    expect(captured).toEqual([30]);
  });

  test("evicts the oldest records beyond the bounded buffer", () => {
    const evicted = new ScrollWriteLedger();
    for (const offset of [0, 10, 20, 30, 40, 50, 60, 70, 80, 90]) {
      evicted.record(offset);
    }

    expect(evicted.classify(0)).toBe("user");

    const retained = new ScrollWriteLedger();
    for (const offset of [0, 10, 20, 30, 40, 50, 60, 70, 80, 90]) {
      retained.record(offset);
    }

    expect(retained.classify(20)).toBe("programmatic");
  });
});

describe("ledgerScrollIO clamp detection", () => {
  test("a delayed settle observes the latest correction before the next measurement", () => {
    const scroller = createClampingScroller({ top: 600, max: 3000 });
    const ledger = new ScrollWriteLedger();
    const listener = vi.fn();
    ledger.subscribe(listener);
    const observation = {
      emit: (_offset: number, _isScrolling: boolean) => {},
      offset: 600,
    };
    const io = ledgerScrollIO<Element, Element>({
      ledger,
      observeElementOffset: (_instance, callback) => {
        observation.emit = callback;
      },
      scrollToFn,
    });
    io.observeElementOffset(scroller.instance, (offset) => {
      observation.offset = offset;
    });
    observation.emit(600, true);
    listener.mockClear();

    io.scrollToFn(observation.offset, { adjustments: 1097 }, scroller.instance);
    observation.emit(600, false);

    expect(observation.offset).toBe(1697);
    expect(listener).not.toHaveBeenCalled();

    observation.emit(1697, true);
    expect(listener).toHaveBeenCalledExactlyOnceWith("programmatic", 1697);

    io.scrollToFn(observation.offset, { adjustments: -296 }, scroller.instance);

    expect(scroller.state.top).toBe(1401);
  });

  test("reports an adjustment write the browser clamped at the end", () => {
    const scroller = createClampingScroller({ top: 600, max: 600 });
    const { onClamp, write } = createClampingIO(scroller);
    write(600, { adjustments: 32 });

    expect(scroller.state.top).toBe(600);
    expect(onClamp).toHaveBeenCalledWith({ intended: 632, applied: 600 });
  });

  test("stays silent for writes that are not adjustments", () => {
    const scroller = createClampingScroller({ top: 600, max: 600 });
    const { onClamp, write } = createClampingIO(scroller);
    write(632, { adjustments: undefined });

    expect(scroller.state.top).toBe(600);
    expect(onClamp).not.toHaveBeenCalled();
  });

  test("stays silent for smooth writes, captured writes, floor clamps, and unclamped writes", () => {
    const smooth = createClampingScroller({ top: 600, max: 600 });
    const smoothIO = createClampingIO(smooth);
    smoothIO.write(600, { adjustments: 32, behavior: "smooth" });

    expect(smoothIO.onClamp).not.toHaveBeenCalled();

    const captured = createClampingScroller({ top: 600, max: 600 });
    const capturedIO = createClampingIO(captured);
    capturedIO.ledger.installCapture(() => true);
    capturedIO.write(600, { adjustments: 32 });

    expect(captured.state.top).toBe(600);
    expect(capturedIO.onClamp).not.toHaveBeenCalled();

    const floor = createClampingScroller({ top: 20, max: 600 });
    const floorIO = createClampingIO(floor);
    floorIO.write(20, { adjustments: -70 });

    expect(floor.state.top).toBe(0);
    expect(floorIO.onClamp).not.toHaveBeenCalled();

    const roomy = createClampingScroller({ top: 600, max: 1000 });
    const roomyIO = createClampingIO(roomy);
    roomyIO.write(600, { adjustments: 32 });

    expect(roomy.state.top).toBe(632);
    expect(roomyIO.onClamp).not.toHaveBeenCalled();
  });

  test("a clamped intent and its repayment classify as one programmatic echo", () => {
    const ledger = new ScrollWriteLedger();
    ledger.record(632);
    ledger.reconcile({ intended: 632, applied: 600, previous: 600 });
    ledger.record(632);
    ledger.reconcile({ intended: 632, applied: 632, previous: 600 });

    expect(ledger.classify(632)).toBe("programmatic");
    expect(ledger.classify(632)).toBe("user");
  });
});
