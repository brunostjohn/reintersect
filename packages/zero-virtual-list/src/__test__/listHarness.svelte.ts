import { flushSync } from "svelte";

interface ObserverRecord {
  callback: ResizeObserverCallback;
  observed: Set<Element>;
}

const observers: ObserverRecord[] = [];

class TrackingResizeObserver {
  readonly #record: ObserverRecord;

  constructor(callback: ResizeObserverCallback) {
    this.#record = { callback, observed: new Set() };
    observers.push(this.#record);
  }

  observe(target: Element) {
    this.#record.observed.add(target);
  }

  unobserve(target: Element) {
    this.#record.observed.delete(target);
  }

  disconnect() {
    this.#record.observed.clear();
  }
}

export const installResizeObserver = () => {
  globalThis.ResizeObserver = TrackingResizeObserver as unknown as typeof ResizeObserver;
  observers.length = 0;
};

export const fireResize = (target: Element, blockSize: number) => {
  const entry = { target, borderBoxSize: [{ blockSize, inlineSize: 0 }] };
  for (const record of observers) {
    if (!record.observed.has(target)) continue;

    record.callback([entry as unknown as ResizeObserverEntry], record as unknown as ResizeObserver);
  }
};

export const VIEWPORT_HEIGHT = 400;
export const CLIENT_WIDTH = 300;
export const GUTTER_WIDTH = 16;

export const createScroller = (viewportHeight = VIEWPORT_HEIGHT) => {
  const element = document.createElement("div");
  document.body.append(element);

  const state = { top: 0, scrollHeight: 0, content: null as (() => number) | null };
  const scrollHeight = () => state.content?.() ?? state.scrollHeight;
  const writes: Array<{ top: number; applied: number }> = [];
  Object.defineProperties(element, {
    scrollTop: {
      configurable: true,
      get: () => state.top,
      set: (value: number) => {
        state.top = value;
      },
    },
    clientHeight: { configurable: true, get: () => viewportHeight },
    clientWidth: { configurable: true, get: () => CLIENT_WIDTH },
    clientTop: { configurable: true, get: () => 0 },
    offsetHeight: { configurable: true, get: () => viewportHeight },
    offsetWidth: { configurable: true, get: () => CLIENT_WIDTH + GUTTER_WIDTH },
    scrollHeight: { configurable: true, get: scrollHeight },
  });
  element.getBoundingClientRect = () =>
    ({
      top: 0,
      left: 0,
      right: CLIENT_WIDTH + GUTTER_WIDTH,
      bottom: viewportHeight,
      width: CLIENT_WIDTH + GUTTER_WIDTH,
      height: viewportHeight,
      x: 0,
      y: 0,
    }) as DOMRect;
  const clampTop = (top: number) =>
    Math.max(0, Math.min(top, Math.max(0, scrollHeight() - viewportHeight)));
  element.scrollTo = ((options?: ScrollToOptions | number) => {
    const top = typeof options === "object" && options !== null ? (options.top ?? 0) : 0;
    const applied = clampTop(top);
    writes.push({ top, applied });
    const moved = applied !== state.top;
    state.top = applied;
    if (moved) element.dispatchEvent(new Event("scroll"));
  }) as typeof element.scrollTo;

  return {
    element,
    writes,
    setScrollHeight: (height: number) => {
      state.scrollHeight = height;
    },
    followContent: (height: () => number) => {
      state.content = height;
    },
    clampToContent: () => {
      state.top = clampTop(state.top);
    },
    gesture: (top: number) => {
      element.dispatchEvent(new KeyboardEvent("keydown", { key: "PageDown" }));
      state.top = clampTop(top);
      element.dispatchEvent(new Event("scroll"));
      flushSync();
    },
    endGesture: () => {
      element.dispatchEvent(new Event("scrollend"));
      flushSync();
    },
  };
};

export type ScrollerHarness = ReturnType<typeof createScroller>;
