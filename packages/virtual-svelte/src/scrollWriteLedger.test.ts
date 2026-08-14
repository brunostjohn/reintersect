import { describe, expect, test } from "vitest";
import { ScrollWriteLedger } from "./scrollWriteLedger";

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
