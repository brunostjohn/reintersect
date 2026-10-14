import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { holdRowsBelow, PaneTop } from "./paneTop.svelte";

const observers: Array<() => void> = [];

class CapturingResizeObserver {
  readonly #callback: () => void;

  constructor(callback: () => void) {
    this.#callback = callback;
  }

  observe() {
    observers.push(this.#callback);
  }

  disconnect() {}
}

const deliver = () => {
  for (const callback of observers) callback();
};

const measured = (node: HTMLElement, initial: number) => {
  const box = { height: initial };
  const read = vi.fn(() => box.height);

  Object.defineProperty(node, "offsetHeight", { configurable: true, get: read });

  return { box, read };
};

beforeEach(() => {
  observers.length = 0;
  vi.stubGlobal("ResizeObserver", CapturingResizeObserver);
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe("holdRowsBelow", () => {
  it("waits for the first observation instead of measuring on attach", () => {
    const scroll = document.createElement("div");
    const top = document.createElement("div");
    scroll.setAttribute("data-circle-pane-scroll", "");
    scroll.append(top);
    document.body.append(scroll);
    const { box, read } = measured(top, 100);

    holdRowsBelow(top);

    expect(read).not.toHaveBeenCalled();

    scroll.scrollTop = 500;
    deliver();

    expect(scroll.scrollTop).toBe(500);

    box.height = 140;
    deliver();

    expect(scroll.scrollTop).toBe(540);

    box.height = 120;
    deliver();

    expect(scroll.scrollTop).toBe(520);
  });

  it("leaves the reader alone while the header is still on screen", () => {
    const scroll = document.createElement("div");
    const top = document.createElement("div");
    scroll.setAttribute("data-circle-pane-scroll", "");
    scroll.append(top);
    document.body.append(scroll);
    const { box } = measured(top, 100);

    holdRowsBelow(top);
    deliver();
    scroll.scrollTop = 40;
    box.height = 160;
    deliver();

    expect(scroll.scrollTop).toBe(40);
  });
});

describe("PaneTop.measureBar", () => {
  it("reports the bar height from the observer, never with a synchronous read", () => {
    const paneTop = new PaneTop();
    const bar = document.createElement("div");
    document.body.append(bar);
    const { box, read } = measured(bar, 44);

    paneTop.measureBar(bar);

    expect(read).not.toHaveBeenCalled();
    expect(paneTop.barHeight).toBe(0);

    deliver();

    expect(paneTop.barHeight).toBe(44);

    box.height = 52;
    deliver();

    expect(paneTop.barHeight).toBe(52);
  });
});
