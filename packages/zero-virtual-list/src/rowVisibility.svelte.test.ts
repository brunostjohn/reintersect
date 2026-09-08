import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { RowVisibility } from "./rowVisibility.svelte";

interface ObserverRecord {
  root: Element | null;
  observed: Element[];
  disconnected: boolean;
  notify: (target: Element, ratio: number) => void;
  unobserve: (target: Element) => void;
}

const observers: ObserverRecord[] = [];

class RecordingIntersectionObserver {
  #record: ObserverRecord;

  constructor(
    callback: (entries: IntersectionObserverEntry[]) => void,
    options?: IntersectionObserverInit,
  ) {
    this.#record = {
      root: (options?.root as Element | null) ?? null,
      observed: [],
      disconnected: false,
      unobserve: vi.fn(),
      notify: (target, ratio) => {
        callback([
          {
            target,
            time: 0,
            isIntersecting: ratio > 0,
            intersectionRatio: ratio,
            boundingClientRect: new DOMRect(0, 0, 600, 2000),
            intersectionRect: new DOMRect(0, 0, 600, 2000 * ratio),
            rootBounds: new DOMRect(0, 0, 600, 800),
          },
        ]);
      },
    };
    observers.push(this.#record);
  }

  observe(target: Element) {
    this.#record.observed.push(target);
  }

  unobserve(target: Element) {
    this.#record.unobserve(target);
  }

  disconnect() {
    this.#record.disconnected = true;
  }
}

beforeEach(() => {
  observers.length = 0;
  vi.stubGlobal("IntersectionObserver", RecordingIntersectionObserver);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("RowVisibility", () => {
  test.each([0.5, 0.2])("enforces the configured visibility ratio %s", (threshold) => {
    const visibility = new RowVisibility("0px");
    const target = document.createElement("div");
    const onChange = vi.fn();
    visibility.observe(target, onChange, { threshold });

    observers[0]?.notify(target, threshold - 0.01);
    expect(onChange).toHaveBeenLastCalledWith(false);
    observers[0]?.notify(target, threshold);
    expect(onChange).toHaveBeenLastCalledWith(true);
    observers[0]?.notify(target, 0);
    expect(onChange).toHaveBeenLastCalledWith(false);
  });

  test("releases an empty threshold pool and ignores callbacks after detach", () => {
    const visibility = new RowVisibility("0px");
    const target = document.createElement("div");
    const onChange = vi.fn();
    const detach = visibility.observe(target, onChange, { threshold: 0.2 });
    detach();

    expect(observers[0]?.disconnected).toBe(true);
    observers[0]?.notify(target, 0.5);
    expect(onChange).not.toHaveBeenCalled();

    visibility.observe(target, onChange, { threshold: 0.2 });
    expect(observers).toHaveLength(2);
  });

  test("detaches from the current observer after its root changes", () => {
    const state = { root: document.createElement("div") };
    const visibility = new RowVisibility("0px", () => state.root);
    const target = document.createElement("div");
    const detach = visibility.observe(target, vi.fn());
    visibility.observe(document.createElement("div"), vi.fn());

    state.root = document.createElement("div");
    visibility.syncRoot();
    detach();

    expect(visibility.root).toBe(state.root);
    expect(observers[1]?.unobserve).toHaveBeenCalledWith(target);
    expect(observers[1]?.disconnected).toBe(false);
  });

  test("syncRoot rebuilds existing pools against the new root and re-observes targets", () => {
    let root: Element | null = null;
    const visibility = new RowVisibility("100px 0px", () => root);
    const target = document.createElement("div");

    visibility.observe(target, () => {});
    expect(observers).toHaveLength(1);
    expect(observers[0]?.root).toBeNull();
    expect(observers[0]?.observed).toEqual([target]);

    root = document.createElement("div");
    visibility.syncRoot();

    expect(observers).toHaveLength(2);
    expect(observers[0]?.disconnected).toBe(true);
    expect(observers[1]?.root).toBe(root);
    expect(observers[1]?.observed).toEqual([target]);
  });

  test("syncRoot with an unchanged root leaves pools alone", () => {
    const root = document.createElement("div");
    const visibility = new RowVisibility("100px 0px", () => root);
    const target = document.createElement("div");

    visibility.observe(target, () => {});
    visibility.syncRoot();

    expect(observers).toHaveLength(1);
    expect(observers[0]?.disconnected).toBe(false);
  });
});
