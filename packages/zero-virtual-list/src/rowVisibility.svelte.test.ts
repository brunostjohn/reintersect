import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { RowVisibility } from "./rowVisibility.svelte";

interface ObserverRecord {
  root: Element | null;
  observed: Element[];
  disconnected: boolean;
}

const observers: ObserverRecord[] = [];

class RecordingIntersectionObserver {
  #record: ObserverRecord;

  constructor(_callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
    this.#record = {
      root: (options?.root as Element | null) ?? null,
      observed: [],
      disconnected: false,
    };
    observers.push(this.#record);
  }

  observe(target: Element) {
    this.#record.observed.push(target);
  }

  unobserve() {}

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
