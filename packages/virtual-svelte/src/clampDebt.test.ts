import { describe, expect, test } from "vitest";
import { ClampDebt } from "./clampDebt";
import { ScrollWriteLedger } from "./scrollWriteLedger";

const createElement = (top: number, max: number) => {
  const state = { top };
  const writes: number[] = [];
  const element = {
    get scrollTop() {
      return state.top;
    },
    scrollTo({ top: target }: { top: number }) {
      writes.push(target);
      state.top = Math.max(0, Math.min(target, max));
    },
  } as unknown as Element;
  return { element, writes, state };
};

describe("ClampDebt", () => {
  test("settles nothing when no clamp was recorded", () => {
    const debt = new ClampDebt();
    const ledger = new ScrollWriteLedger();
    const { element, writes } = createElement(600, 600);

    expect(debt.pending).toBe(false);
    expect(debt.settle({ ledger, element })).toBe(false);
    expect(writes).toEqual([]);
  });

  test("repays the recorded intent once the target is reachable and records it as programmatic", () => {
    const debt = new ClampDebt();
    const ledger = new ScrollWriteLedger();
    const { element, writes, state } = createElement(600, 1880);
    debt.record({ intended: 1880, applied: 600 });

    expect(debt.pending).toBe(true);
    expect(debt.settle({ ledger, element })).toBe(true);
    expect(writes).toEqual([1880]);
    expect(state.top).toBe(1880);
    expect(debt.pending).toBe(false);
    expect(ledger.classify(1880)).toBe("programmatic");
  });

  test("drops debt when the offset moved since the clamp", () => {
    const debt = new ClampDebt();
    const ledger = new ScrollWriteLedger();
    const { element, writes } = createElement(650, 1880);
    debt.record({ intended: 1880, applied: 600 });

    expect(debt.settle({ ledger, element })).toBe(false);
    expect(writes).toEqual([]);
    expect(debt.pending).toBe(false);
  });

  test("keeps the latest clamp only", () => {
    const debt = new ClampDebt();
    const ledger = new ScrollWriteLedger();
    const { element, writes } = createElement(600, 2000);
    debt.record({ intended: 1880, applied: 600 });
    debt.record({ intended: 1549, applied: 600 });

    expect(debt.settle({ ledger, element })).toBe(true);
    expect(writes).toEqual([1549]);
  });

  test("hands the delta to an installed capture instead of writing", () => {
    const debt = new ClampDebt();
    const ledger = new ScrollWriteLedger();
    const captured: number[] = [];
    ledger.installCapture((delta) => {
      captured.push(delta);
      return true;
    });
    const { element, writes } = createElement(600, 1880);
    debt.record({ intended: 1880, applied: 600 });

    expect(debt.settle({ ledger, element })).toBe(true);
    expect(captured).toEqual([1280]);
    expect(writes).toEqual([]);
  });
});
