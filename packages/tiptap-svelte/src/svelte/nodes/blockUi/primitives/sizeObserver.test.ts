// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { observeSize } from "./sizeObserver.ts";

const entryFor = (target: Element) => ({ target }) as unknown as ResizeObserverEntry;

const stubObserver = () => {
  const calls = { created: 0, observed: 0, unobserved: 0 };
  const deliveries: Array<(entries: ReadonlyArray<ResizeObserverEntry>) => void> = [];

  vi.stubGlobal(
    "ResizeObserver",
    class StubResizeObserver {
      constructor(callback: (entries: ReadonlyArray<ResizeObserverEntry>) => void) {
        calls.created += 1;
        deliveries.push(callback);
      }

      observe() {
        calls.observed += 1;
      }

      unobserve() {
        calls.unobserved += 1;
      }

      disconnect() {
        return undefined;
      }
    },
  );

  return {
    calls,
    deliver: (...targets: ReadonlyArray<Element>) => {
      for (const deliver of deliveries) deliver(targets.map(entryFor));
    },
  };
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("observeSize", () => {
  it("shares one observer between every element", () => {
    const { calls } = stubObserver();

    observeSize(document.createElement("div"), () => undefined);
    observeSize(document.createElement("div"), () => undefined);

    expect(calls.created).toBe(1);
  });

  it("delivers an element's entries to each of its subscribers and nobody else", () => {
    const { deliver } = stubObserver();
    const label = document.createElement("span");
    const other = document.createElement("span");
    const first = vi.fn();
    const second = vi.fn();
    const stranger = vi.fn();

    observeSize(label, first);
    observeSize(label, second);
    observeSize(other, stranger);
    deliver(label);

    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
    expect(stranger).not.toHaveBeenCalled();
  });

  it("unobserves an element only once its last subscriber leaves", () => {
    const { calls, deliver } = stubObserver();
    const label = document.createElement("span");
    const first = vi.fn();
    const second = vi.fn();
    const stopFirst = observeSize(label, first);
    const stopSecond = observeSize(label, second);

    stopFirst();
    expect(calls.unobserved).toBe(0);

    stopSecond();
    deliver(label);

    expect(calls.unobserved).toBe(1);
    expect(first).not.toHaveBeenCalled();
    expect(second).not.toHaveBeenCalled();
  });

  it("does nothing where ResizeObserver is missing", () => {
    vi.stubGlobal("ResizeObserver", undefined);

    expect(() => observeSize(document.createElement("div"), () => undefined)()).not.toThrow();
  });
});
