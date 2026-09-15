import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { RowVisibility } from "./rowVisibility.svelte";

interface ObserverRecord {
  callback: IntersectionObserverCallback;
  root: Element | null;
  observed: Element[];
  disconnected: boolean;
}

const observers: ObserverRecord[] = [];

class RecordingIntersectionObserver {
  #record: ObserverRecord;

  constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
    this.#record = {
      callback,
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
  test("enforces a nonzero intersection threshold across initial and subsequent entries", () => {
    const visibility = new RowVisibility("0px 0px", () => null);
    const target = document.createElement("div");
    const states: boolean[] = [];
    visibility.observe(target, (visible) => states.push(visible), { threshold: 0.5 });

    const [observer] = observers;
    if (observer === undefined) throw new Error("Expected an intersection observer");

    const emit = (isIntersecting: boolean, intersectionRatio: number) =>
      observer.callback(
        [
          {
            target,
            isIntersecting,
            intersectionRatio,
          } as unknown as IntersectionObserverEntry,
        ],
        observer as unknown as IntersectionObserver,
      );

    emit(true, 0.01);
    emit(true, 0.5);
    emit(true, 0.49);

    expect(states).toEqual([false, true, false]);
  });

  test("preserves isIntersecting behavior for the default threshold", () => {
    const visibility = new RowVisibility("0px 0px", () => null);
    const target = document.createElement("div");
    const states: boolean[] = [];
    visibility.observe(target, (visible) => states.push(visible));

    const [observer] = observers;
    if (observer === undefined) throw new Error("Expected an intersection observer");

    observer.callback(
      [
        {
          target,
          isIntersecting: true,
          intersectionRatio: 0,
        } as unknown as IntersectionObserverEntry,
        {
          target,
          isIntersecting: false,
          intersectionRatio: 1,
        } as unknown as IntersectionObserverEntry,
      ],
      observer as unknown as IntersectionObserver,
    );

    expect(states).toEqual([true, false]);
  });

  test("removes empty observer pools after cleanup", () => {
    const visibility = new RowVisibility("0px 0px", () => null);
    const target = document.createElement("div");
    const stop = visibility.observe(target, () => {}, { threshold: 0.5 });

    stop();

    expect(observers[0]?.disconnected).toBe(true);
    visibility.observe(target, () => {}, { threshold: 0.5 });
    expect(observers).toHaveLength(2);
  });

  test("removes an empty remapped pool from the active root map", () => {
    const fixture = { root: null as Element | null };
    const visibility = new RowVisibility("0px 0px", () => fixture.root);
    const target = document.createElement("div");
    const stop = visibility.observe(target, () => {}, { threshold: 0.5 });

    fixture.root = document.createElement("div");
    visibility.syncRoot();
    stop();

    expect(observers[1]?.disconnected).toBe(true);
    visibility.observe(target, () => {}, { threshold: 0.5 });
    expect(observers).toHaveLength(3);
  });

  test("syncRoot rebuilds existing pools against the new root and re-observes targets", () => {
    const fixture = { root: null as Element | null };
    const visibility = new RowVisibility("100px 0px", () => fixture.root);
    const target = document.createElement("div");

    visibility.observe(target, () => {});
    expect(observers).toHaveLength(1);
    expect(observers[0]?.root).toBeNull();
    expect(observers[0]?.observed).toEqual([target]);

    fixture.root = document.createElement("div");
    visibility.syncRoot();

    expect(observers).toHaveLength(2);
    expect(observers[0]?.disconnected).toBe(true);
    expect(observers[1]?.root).toBe(fixture.root);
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

test("visibility reads current list-owned viewport insets", () => {
  const insets = { top: 40, bottom: 56 };
  const visibility = new RowVisibility(
    "0px",
    () => null,
    () => insets,
  );
  expect(visibility.viewportInsets).toEqual({ top: 40, bottom: 56 });
  insets.top = 64;
  expect(visibility.viewportInsets.top).toBe(64);
});
