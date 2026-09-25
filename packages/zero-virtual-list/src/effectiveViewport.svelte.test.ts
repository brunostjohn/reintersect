import type { SafeAreaInsets } from "./effectiveViewport.svelte";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { EffectiveViewport } from "./effectiveViewport.svelte";

interface ResizeRecord {
  trigger: () => void;
  observed: Element[];
  unobserved: Element[];
  disconnected: boolean;
}

const resizeObservers: ResizeRecord[] = [];

class RecordingResizeObserver {
  #record: ResizeRecord;

  constructor(callback: ResizeObserverCallback) {
    this.#record = {
      trigger: () => callback([], this as unknown as ResizeObserver),
      observed: [],
      unobserved: [],
      disconnected: false,
    };
    resizeObservers.push(this.#record);
  }

  observe(target: Element) {
    this.#record.observed.push(target);
  }

  unobserve(target: Element) {
    this.#record.unobserved.push(target);
  }

  disconnect() {
    this.#record.disconnected = true;
  }
}

interface Geometry {
  clientHeight?: number;
  top?: number;
  scrollTop?: number;
  clientTop?: number;
  offsetHeight?: number;
}

const setGeometry = (element: HTMLElement, geometry: Geometry) => {
  Object.defineProperties(element, {
    clientHeight: { configurable: true, value: geometry.clientHeight ?? 0 },
    scrollTop: { configurable: true, value: geometry.scrollTop ?? 0 },
    clientTop: { configurable: true, value: geometry.clientTop ?? 0 },
    offsetHeight: { configurable: true, value: geometry.offsetHeight ?? 0 },
  });
  element.getBoundingClientRect = () =>
    ({ top: geometry.top ?? 0, height: geometry.clientHeight ?? 0 }) as DOMRect;
};

const mountViewport = (options?: { safeArea?: () => SafeAreaInsets }) => {
  const scroller = document.createElement("div");
  const list = document.createElement("div");
  scroller.append(list);
  document.body.append(scroller);
  setGeometry(scroller, { clientHeight: 600 });
  setGeometry(list, { top: 50 });

  const holder: { viewport?: EffectiveViewport } = {};
  const cleanup = $effect.root(() => {
    holder.viewport = new EffectiveViewport({
      getScrollElement: () => scroller,
      getListElement: () => list,
      safeArea: options?.safeArea,
    });
  });
  flushSync();

  const { viewport } = holder;
  if (!viewport) throw new Error("Expected viewport");

  return {
    viewport,
    scroller,
    list,
    cleanup: () => {
      cleanup();
      scroller.remove();
    },
  };
};

beforeEach(() => {
  resizeObservers.length = 0;
  vi.stubGlobal("ResizeObserver", RecordingResizeObserver);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("EffectiveViewport geometry", () => {
  test("mount recalculates height and the list-origin scroll margin", () => {
    const { viewport, cleanup } = mountViewport();

    expect(viewport.height).toBe(600);
    expect(viewport.scrollMargin).toBe(50);
    expect(viewport.scrollPaddingStart).toBe(0);
    expect(viewport.scrollPaddingEnd).toBe(0);
    expect(viewport.effectiveHeight).toBe(600);
    expect(resizeObservers[0]?.observed).toHaveLength(2);

    cleanup();
  });

  test("a resize observer tick picks up new geometry", () => {
    const { viewport, scroller, cleanup } = mountViewport();

    setGeometry(scroller, { clientHeight: 500 });
    resizeObservers[0]?.trigger();

    expect(viewport.height).toBe(500);

    cleanup();
  });

  test("a growing preceding article updates the origin without resizing the list or scroller", async () => {
    const { viewport, scroller, list, cleanup } = mountViewport();
    const article = document.createElement("article");
    scroller.prepend(article);
    await Promise.resolve();
    setGeometry(article, { offsetHeight: 95 });
    setGeometry(list, { top: 145 });
    for (const observer of resizeObservers) {
      if (observer.observed.includes(article)) observer.trigger();
    }
    expect(viewport.height).toBe(600);
    expect(viewport.scrollMargin).toBe(145);
    cleanup();
  });

  test("explicit invalidate picks up new geometry without an event", () => {
    const { viewport, scroller, list, cleanup } = mountViewport();

    setGeometry(scroller, { clientHeight: 400, scrollTop: 120 });
    setGeometry(list, { top: -40 });
    viewport.invalidate();

    expect(viewport.height).toBe(400);
    expect(viewport.scrollMargin).toBe(80);

    cleanup();
  });

  test("a visualViewport resize invalidates", () => {
    const visualViewport = new EventTarget();
    Object.defineProperty(window, "visualViewport", { configurable: true, value: visualViewport });
    const { viewport, scroller, cleanup } = mountViewport();

    setGeometry(scroller, { clientHeight: 320 });
    visualViewport.dispatchEvent(new Event("resize"));

    expect(viewport.height).toBe(320);

    cleanup();
    Object.defineProperty(window, "visualViewport", { configurable: true, value: undefined });
  });

  test("effect teardown disconnects the resize observer", () => {
    const { cleanup } = mountViewport();

    cleanup();

    expect(resizeObservers[0]?.disconnected).toBe(true);
  });

  test("the safe-area probe is cached until a visualViewport resize", () => {
    const visualViewport = new EventTarget();
    Object.defineProperty(window, "visualViewport", { configurable: true, value: visualViewport });
    const { viewport, cleanup } = mountViewport();
    const createElement = vi.spyOn(document, "createElement");

    viewport.invalidate();
    viewport.invalidate();
    expect(createElement).not.toHaveBeenCalled();

    visualViewport.dispatchEvent(new Event("resize"));
    expect(createElement).toHaveBeenCalledTimes(1);

    createElement.mockRestore();
    cleanup();
    Object.defineProperty(window, "visualViewport", { configurable: true, value: undefined });
  });
});

describe("EffectiveViewport occlusion and safe areas", () => {
  test("static and element occlusions reduce the effective height until released", () => {
    const { viewport, cleanup } = mountViewport();
    const chrome = document.createElement("div");
    setGeometry(chrome, { offsetHeight: 48 });

    const releaseTop = viewport.registerOcclusion({ edge: "top", height: 64 });
    const releaseBottom = viewport.registerOcclusion({ edge: "bottom", element: chrome });

    expect(viewport.scrollPaddingStart).toBe(64);
    expect(viewport.scrollPaddingEnd).toBe(48);
    expect(viewport.effectiveHeight).toBe(488);
    expect(resizeObservers[0]?.observed).toContain(chrome);

    releaseTop();
    releaseBottom();

    expect(viewport.scrollPaddingStart).toBe(0);
    expect(viewport.scrollPaddingEnd).toBe(0);
    expect(viewport.effectiveHeight).toBe(600);
    expect(resizeObservers[0]?.unobserved).toContain(chrome);

    cleanup();
  });

  test("an occlusion registered before mount is observed at mount", () => {
    const scroller = document.createElement("div");
    const list = document.createElement("div");
    scroller.append(list);
    document.body.append(scroller);
    setGeometry(scroller, { clientHeight: 600 });
    setGeometry(list, { top: 50 });
    const chrome = document.createElement("div");
    setGeometry(chrome, { offsetHeight: 32 });

    const holder: { viewport?: EffectiveViewport } = {};
    const cleanup = $effect.root(() => {
      holder.viewport = new EffectiveViewport({
        getScrollElement: () => scroller,
        getListElement: () => list,
      });
      holder.viewport.registerOcclusion({ edge: "bottom", element: chrome });
    });
    flushSync();

    expect(resizeObservers[0]?.observed).toContain(chrome);
    expect(holder.viewport?.scrollPaddingEnd).toBe(32);

    cleanup();
    scroller.remove();
  });

  test("an occlusion element resize flows through the observer", () => {
    const { viewport, cleanup } = mountViewport();
    const chrome = document.createElement("div");
    setGeometry(chrome, { offsetHeight: 40 });
    viewport.registerOcclusion({ edge: "top", element: chrome });

    setGeometry(chrome, { offsetHeight: 90 });
    resizeObservers[0]?.trigger();

    expect(viewport.scrollPaddingStart).toBe(90);

    cleanup();
  });

  test("safe-area insets stack with occlusions", () => {
    const { viewport, cleanup } = mountViewport({ safeArea: () => ({ top: 20, bottom: 10 }) });

    expect(viewport.scrollPaddingStart).toBe(20);
    expect(viewport.scrollPaddingEnd).toBe(10);
    expect(viewport.effectiveHeight).toBe(570);

    viewport.registerOcclusion({ edge: "top", height: 64 });

    expect(viewport.scrollPaddingStart).toBe(84);
    expect(viewport.effectiveHeight).toBe(506);

    cleanup();
  });
});

describe("EffectiveViewport centerOffset", () => {
  test("centers the target inside the effective viewport", () => {
    const { viewport, cleanup } = mountViewport();

    expect(viewport.centerOffset({ targetTop: 5000, targetHeight: 100 })).toBe(4800);

    viewport.registerOcclusion({ edge: "top", height: 64 });
    viewport.registerOcclusion({ edge: "bottom", height: 48 });

    expect(viewport.centerOffset({ targetTop: 5000, targetHeight: 100 })).toBe(4792);

    cleanup();
  });

  test("clamps at the start boundary", () => {
    const { viewport, cleanup } = mountViewport();

    expect(viewport.centerOffset({ targetTop: 10, targetHeight: 100 })).toBe(0);

    cleanup();
  });

  test("clamps at the end boundary when totalSize is known", () => {
    const { viewport, cleanup } = mountViewport();

    expect(viewport.centerOffset({ targetTop: 900, targetHeight: 100, totalSize: 1000 })).toBe(450);
    expect(viewport.centerOffset({ targetTop: 400, targetHeight: 100, totalSize: 500 })).toBe(0);

    cleanup();
  });
});
