import { flushSync } from "svelte";
import { RunesVirtualizer, type RunesVirtualizerOptions } from "#virtualizer.svelte";

export type TestOptions = RunesVirtualizerOptions<Element, Element>;

type ResizeEntries = Array<{ target: Element; borderBoxSize: Array<{ blockSize: number }> }>;

const resizeCallbacks: Array<(entries: ResizeEntries) => void> = [];

class ResizeObserverStub {
  constructor(callback: (entries: ResizeEntries) => void) {
    resizeCallbacks.push(callback);
  }

  observe() {}
  unobserve() {}
  disconnect() {}
}

globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;

export const CLIENT_WIDTH = 300;
export const GUTTER_WIDTH = 16;

export const fireResize = (target: Element, blockSize: number) => {
  const callback = resizeCallbacks.at(-1);
  if (!callback) throw new Error("no resize observer registered");

  callback([{ target, borderBoxSize: [{ blockSize }] }]);
};

export function createDom(viewportHeight = 400) {
  const element = document.createElement("div");
  const sizer = document.createElement("div");
  element.appendChild(sizer);
  document.body.appendChild(element);

  const writes: Array<{ top: number; applied: number; sizerHeight: number }> = [];
  const scroll = { top: 0, cb: null as ((offset: number, isScrolling: boolean) => void) | null };
  const sizerHeight = () => Number.parseFloat(sizer.style.height || "0");

  Object.defineProperties(element, {
    scrollTop: { get: () => scroll.top },
    scrollHeight: { get: sizerHeight },
    clientHeight: { get: () => viewportHeight },
    clientWidth: { get: () => CLIENT_WIDTH },
  });
  element.getBoundingClientRect = () =>
    ({
      left: 0,
      top: 0,
      right: CLIENT_WIDTH + GUTTER_WIDTH,
      bottom: viewportHeight,
      width: CLIENT_WIDTH + GUTTER_WIDTH,
      height: viewportHeight,
      x: 0,
      y: 0,
    }) as DOMRect;
  element.scrollTo = ((options?: { top?: number }) => {
    const top = options?.top ?? 0;
    const applied = Math.max(0, Math.min(top, sizerHeight() - viewportHeight));
    writes.push({ top, applied, sizerHeight: sizerHeight() });
    scroll.top = applied;
  }) as typeof element.scrollTo;

  return {
    element,
    sizer,
    writes,
    observeElementRect: ((_instance, cb) => {
      cb({ width: 300, height: viewportHeight });
    }) as NonNullable<TestOptions["observeElementRect"]>,
    observeElementOffset: ((_instance, cb) => {
      scroll.cb = cb;
      return () => {
        scroll.cb = null;
      };
    }) as NonNullable<TestOptions["observeElementOffset"]>,
    deliverScroll: (isScrolling = false) => scroll.cb?.(scroll.top, isScrolling),
    userScroll: (top: number) => {
      scroll.top = Math.max(0, Math.min(top, sizerHeight() - viewportHeight));
      scroll.cb?.(scroll.top, true);
    },
    hasOffsetObserver: () => scroll.cb !== null,
  };
}

export type HarnessDom = ReturnType<typeof createDom>;

export function baseOptions(dom: HarnessDom): TestOptions {
  return {
    count: 50,
    estimateSize: () => 20,
    getScrollElement: () => dom.element,
    observeElementRect: dom.observeElementRect,
    observeElementOffset: dom.observeElementOffset,
  };
}

export function mountAdapter(dom: HarnessDom, options: () => TestOptions | null) {
  const state = { adapter: null as RunesVirtualizer<Element, Element> | null, beats: 0 };
  const dispose = $effect.root(() => {
    const adapter = new RunesVirtualizer(options);
    state.adapter = adapter;
    $effect.pre(() => {
      dom.sizer.style.height = `${adapter.totalSize - adapter.pendingShift}px`;
    });
    $effect(() => {
      void state.adapter?.items;
      state.beats += 1;
    });
  });
  flushSync();

  const { adapter } = state;
  if (adapter === null) throw new Error("adapter not constructed");

  return { adapter, heartbeat: () => state.beats, dispose };
}

export function createRow(dom: HarnessDom, index: number, height: number) {
  const node = document.createElement("div");
  node.setAttribute("data-index", String(index));
  const size = { height };
  Object.defineProperty(node, "offsetHeight", { get: () => size.height });
  dom.sizer.appendChild(node);
  return { node, size };
}

export const fireWheel = (element: Element) => element.dispatchEvent(new Event("wheel"));

export const fireTouchStart = (element: Element) => element.dispatchEvent(new Event("touchstart"));

export const fireTouchEnd = (element: Element) => element.dispatchEvent(new Event("touchend"));

export const fireTouchCancel = (element: Element) =>
  element.dispatchEvent(new Event("touchcancel"));

export const fireKey = (element: Element, key: string) =>
  element.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));

export const firePointerDown = (element: Element, clientX: number) =>
  element.dispatchEvent(new PointerEvent("pointerdown", { clientX, bubbles: true }));

export const firePointerUp = (element: Element) =>
  element.ownerDocument.dispatchEvent(new PointerEvent("pointerup", { bubbles: true }));

export const fireDomScroll = (element: Element) => element.dispatchEvent(new Event("scroll"));

export const fireScrollEnd = (element: Element) => element.dispatchEvent(new Event("scrollend"));

export const gestureScroll = (dom: HarnessDom, top: number) => {
  dom.userScroll(top);
  fireDomScroll(dom.element);
};
