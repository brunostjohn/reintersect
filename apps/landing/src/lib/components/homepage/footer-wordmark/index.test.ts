import type { OrnamentEngagement } from "$lib/components/homepage/feature-types";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TOUCH_LINGER_MS } from "$lib/components/homepage/touch-gesture";

interface HarnessOptions {
  reducedMotion?: boolean;
  finePointer?: boolean;
}

interface PointerInit {
  clientX?: number;
  clientY?: number;
  pointerType?: string;
  pointerId?: number;
}

const SVG_NS = "http://www.w3.org/2000/svg";
const cleanup = new Set<() => void>();

afterEach(() => {
  cleanup.forEach((destroy) => {
    destroy();
  });
  cleanup.clear();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

class TestMediaQueryList extends EventTarget {
  constructor(public matches: boolean) {
    super();
  }

  setMatches(matches: boolean) {
    this.matches = matches;
    this.dispatchEvent(new Event("change"));
  }
}

class TestIntersectionObserver {
  readonly observe = vi.fn<(element: Element) => void>();
  readonly disconnect = vi.fn<() => void>();

  constructor(
    readonly callback: IntersectionObserverCallback,
    readonly options?: IntersectionObserverInit,
  ) {
    observers.push(this);
  }

  emit(intersectionRatio: number) {
    this.callback(
      [{ isIntersecting: intersectionRatio > 0, intersectionRatio }] as IntersectionObserverEntry[],
      this as unknown as IntersectionObserver,
    );
  }
}

const observers: TestIntersectionObserver[] = [];

const pointerEvent = (type: string, init: PointerInit) => {
  const event = new MouseEvent(type, {
    clientX: init.clientX ?? 0,
    clientY: init.clientY ?? 0,
    bubbles: false,
  });
  Object.defineProperty(event, "pointerType", { value: init.pointerType ?? "mouse" });
  Object.defineProperty(event, "pointerId", { value: init.pointerId ?? 1 });
  return event;
};

const createHarness = async ({
  reducedMotion = false,
  finePointer = true,
}: HarnessOptions = {}) => {
  vi.resetModules();
  observers.length = 0;

  const runtime = { now: 1000, frameId: 0, hidden: false };
  const frames = new Map<number, FrameRequestCallback>();
  const motion = new TestMediaQueryList(reducedMotion);
  const pointer = new TestMediaQueryList(finePointer);
  vi.stubGlobal("IntersectionObserver", TestIntersectionObserver);
  vi.stubGlobal("matchMedia", (query: string) =>
    query.includes("prefers-reduced-motion") ? motion : pointer,
  );
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    runtime.frameId += 1;
    frames.set(runtime.frameId, callback);
    return runtime.frameId;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => {
    frames.delete(id);
  });
  vi.spyOn(document, "hidden", "get").mockImplementation(() => runtime.hidden);

  const band = document.createElement("div");
  Object.assign(band, {
    setPointerCapture: vi.fn<(pointerId: number) => void>(),
    releasePointerCapture: vi.fn<(pointerId: number) => void>(),
  });
  const svg = document.createElementNS(SVG_NS, "svg") as SVGSVGElement;
  const outline = document.createElementNS(SVG_NS, "g") as SVGGElement;
  const spotlight = document.createElementNS(SVG_NS, "radialGradient") as SVGRadialGradientElement;
  const paths = [0, 1, 2].map(() => document.createElementNS(SVG_NS, "path"));
  outline.append(...paths);
  svg.append(spotlight, outline);
  band.appendChild(svg);
  band.dataset.draw = "armed";
  document.body.appendChild(band);
  vi.spyOn(svg, "getBoundingClientRect").mockReturnValue({
    left: 0,
    top: 0,
    width: 1110,
    height: 156,
  } as DOMRect);

  const onEngage = vi.fn<(engagement: OrnamentEngagement) => void>();
  const { createFooterWordmark } = await import("./index");
  const controller = createFooterWordmark({ band, svg, spotlight, onEngage });
  cleanup.add(controller.destroy);

  const dispatchTouch = (type: string, init: { clientX?: number; clientY?: number } = {}) => {
    band.dispatchEvent(pointerEvent(type, { ...init, pointerType: "touch" }));
  };
  const touchDown = (clientX: number, clientY: number) => {
    dispatchTouch("pointerdown", { clientX, clientY });
  };
  const touchMove = (clientX: number, clientY: number) => {
    dispatchTouch("pointermove", { clientX, clientY });
  };
  const touchUp = (clientX: number, clientY: number) => {
    dispatchTouch("pointerup", { clientX, clientY });
  };
  const touchCancel = () => {
    dispatchTouch("pointercancel");
  };

  const runFrames = (count: number, stepMs = 16) => {
    Array.from({ length: count }).forEach(() => {
      const pending = [...frames.entries()];
      frames.clear();
      runtime.now += stepMs;
      pending.forEach(([, callback]) => {
        callback(runtime.now);
      });
    });
  };

  const spot = () => ({
    cx: Number(spotlight.getAttribute("cx")),
    cy: Number(spotlight.getAttribute("cy")),
  });

  return {
    band,
    svg,
    paths,
    spotlight,
    controller,
    motion,
    pointer,
    frames,
    runtime,
    runFrames,
    spot,
    onEngage,
    touchDown,
    touchMove,
    touchUp,
    touchCancel,
  };
};

describe("footer wordmark draw-in", () => {
  it("draws once on arrival and never re-draws", async () => {
    const { band } = await createHarness();
    const [observer] = observers;

    expect(observer?.options).toEqual({ threshold: 0.35 });
    expect(observer?.observe).toHaveBeenCalledWith(band);

    observer?.emit(0);
    expect(band.dataset.draw).toBe("armed");
    expect(observer?.disconnect).not.toHaveBeenCalled();

    observer?.emit(0.2);
    expect(band.dataset.draw).toBe("armed");
    expect(observer?.disconnect).not.toHaveBeenCalled();

    observer?.emit(0.5);
    expect(band.dataset.draw).toBe("drawn");
    expect(observer?.disconnect).toHaveBeenCalledOnce();

    observer?.emit(0);
    observer?.emit(1);
    expect(band.dataset.draw).toBe("drawn");
    expect(observer?.disconnect).toHaveBeenCalledOnce();
  });

  it("draws straight away when hydrated in view", async () => {
    const { band } = await createHarness();
    const [observer] = observers;

    observer?.emit(0.8);
    expect(band.dataset.draw).toBe("drawn");
    expect(observer?.disconnect).toHaveBeenCalledOnce();
  });

  it("stays armed when hydrated short of the threshold", async () => {
    const { band } = await createHarness();
    const [observer] = observers;

    observer?.emit(0.1);
    expect(band.dataset.draw).toBe("armed");
    expect(observer?.disconnect).not.toHaveBeenCalled();
  });

  it("does not observe under reduced motion", async () => {
    const { band } = await createHarness({ reducedMotion: true });

    expect(observers).toHaveLength(0);
    expect(band.dataset.draw).toBe("armed");
  });

  it("finishes an armed draw immediately when reduced motion turns on", async () => {
    const { band, motion } = await createHarness();
    const [observer] = observers;

    motion.setMatches(true);
    expect(band.dataset.draw).toBe("drawn");
    expect(observer?.disconnect).toHaveBeenCalledOnce();
  });
});

describe("footer wordmark spotlight", () => {
  it("reveals on mouse enter, snaps to the pointer, then eases toward later moves", async () => {
    const { band, frames, runFrames, spot } = await createHarness();

    band.dispatchEvent(pointerEvent("pointerenter", { clientX: 555, clientY: 78 }));
    expect(band.dataset.reveal).toBe("on");
    expect(spot()).toEqual({ cx: 431.5, cy: 55 });
    expect(frames.size).toBe(0);

    band.dispatchEvent(pointerEvent("pointermove", { clientX: 1110, clientY: 156 }));
    expect(frames.size).toBe(1);

    runFrames(1);
    const first = spot();
    expect(first.cx).toBeGreaterThan(431.5);
    expect(first.cx).toBeLessThan(709);

    runFrames(200);
    expect(spot()).toEqual({ cx: 709, cy: 94 });
    expect(frames.size).toBe(0);
  });

  it("ignores touch and coarse pointers", async () => {
    const touch = await createHarness();
    touch.band.dispatchEvent(
      pointerEvent("pointerenter", { clientX: 10, clientY: 10, pointerType: "touch" }),
    );
    touch.band.dispatchEvent(
      pointerEvent("pointermove", { clientX: 20, clientY: 20, pointerType: "touch" }),
    );
    expect(touch.band.dataset.reveal).toBeUndefined();
    expect(touch.frames.size).toBe(0);
    touch.controller.destroy();

    const coarse = await createHarness({ finePointer: false });
    coarse.band.dispatchEvent(pointerEvent("pointerenter", { clientX: 10, clientY: 10 }));
    expect(coarse.band.dataset.reveal).toBeUndefined();
    expect(coarse.spotlight.getAttribute("cx")).toBeNull();
  });

  it("pauses while suspended or hidden and resumes afterwards", async () => {
    const { band, controller, frames, runtime, runFrames, spot } = await createHarness();

    band.dispatchEvent(pointerEvent("pointerenter", { clientX: 0, clientY: 0 }));
    band.dispatchEvent(pointerEvent("pointermove", { clientX: 1110, clientY: 156 }));
    controller.setSuspended(true);
    expect(frames.size).toBe(0);

    controller.setSuspended(false);
    expect(frames.size).toBe(1);

    runtime.hidden = true;
    document.dispatchEvent(new Event("visibilitychange"));
    expect(frames.size).toBe(0);

    runtime.hidden = false;
    document.dispatchEvent(new Event("visibilitychange"));
    runFrames(200);
    expect(spot()).toEqual({ cx: 709, cy: 94 });
  });

  it("follows without lag under reduced motion", async () => {
    const { band, frames, spot } = await createHarness({ reducedMotion: true });

    band.dispatchEvent(pointerEvent("pointerenter", { clientX: 0, clientY: 0 }));
    band.dispatchEvent(pointerEvent("pointermove", { clientX: 1110, clientY: 156 }));
    expect(spot()).toEqual({ cx: 709, cy: 94 });
    expect(frames.size).toBe(0);
  });

  it("clears the reveal and pending frames on leave", async () => {
    const { band, frames } = await createHarness();

    band.dispatchEvent(pointerEvent("pointerenter", { clientX: 0, clientY: 0 }));
    band.dispatchEvent(pointerEvent("pointermove", { clientX: 500, clientY: 50 }));
    expect(frames.size).toBe(1);

    band.dispatchEvent(pointerEvent("pointerleave", {}));
    expect(band.dataset.reveal).toBeUndefined();
    expect(frames.size).toBe(0);
  });

  it("removes every listener and observer on destroy", async () => {
    const { band, controller, frames, spotlight, touchDown, touchMove } = await createHarness();
    const [observer] = observers;

    band.dispatchEvent(pointerEvent("pointerenter", { clientX: 0, clientY: 0 }));
    band.dispatchEvent(pointerEvent("pointermove", { clientX: 500, clientY: 50 }));
    controller.destroy();
    expect(frames.size).toBe(0);
    expect(observer?.disconnect).toHaveBeenCalledOnce();

    const before = spotlight.getAttribute("cx");
    band.dispatchEvent(pointerEvent("pointerleave", {}));
    band.dispatchEvent(pointerEvent("pointerenter", { clientX: 900, clientY: 100 }));
    band.dispatchEvent(pointerEvent("pointermove", { clientX: 1000, clientY: 100 }));
    touchDown(900, 100);
    touchMove(1000, 100);
    expect(band.dataset.reveal).toBe("on");
    expect(spotlight.getAttribute("cx")).toBe(before);
    expect(frames.size).toBe(0);
  });
});

describe("footer wordmark touch", () => {
  it("reveals the wordmark under a dragging finger and fades after release", async () => {
    const { band, frames, runFrames, spot, touchDown, touchMove, touchUp } = await createHarness();

    touchDown(555, 78);
    expect(band.dataset.reveal).toBe("on");
    expect(spot()).toEqual({ cx: 431.5, cy: 55 });
    expect(frames.size).toBe(0);

    touchMove(1110, 156);
    expect(frames.size).toBe(1);

    runFrames(1);
    const first = spot();
    expect(first.cx).toBeGreaterThan(431.5);
    expect(first.cx).toBeLessThan(709);

    runFrames(200);
    expect(spot()).toEqual({ cx: 709, cy: 94 });

    touchUp(1110, 156);
    expect(band.dataset.reveal).toBeUndefined();
    expect(frames.size).toBe(0);
  });

  it("keeps the reveal through a synthetic pointerleave during a touch", async () => {
    const { band, touchDown, touchUp } = await createHarness();

    touchDown(300, 40);
    expect(band.dataset.reveal).toBe("on");

    band.dispatchEvent(pointerEvent("pointerleave", { pointerType: "touch" }));
    expect(band.dataset.reveal).toBe("on");

    touchUp(900, 120);
    expect(band.dataset.reveal).toBeUndefined();
  });

  it("pulses the spotlight for a tap and clears it after the linger", async () => {
    vi.useFakeTimers();
    const { band, spot, touchDown, touchUp } = await createHarness();

    touchDown(555, 78);
    expect(band.dataset.reveal).toBe("on");
    expect(spot()).toEqual({ cx: 431.5, cy: 55 });

    touchUp(555, 78);
    expect(band.dataset.reveal).toBe("on");

    vi.advanceTimersByTime(TOUCH_LINGER_MS);
    expect(band.dataset.reveal).toBeUndefined();
  });

  it("releases when the browser cancels a vertical swipe", async () => {
    const { band, frames, touchCancel, touchDown, touchMove } = await createHarness();

    touchDown(400, 60);
    touchMove(400, 140);
    expect(band.dataset.reveal).toBe("on");
    expect(frames.size).toBe(1);

    touchCancel();
    expect(band.dataset.reveal).toBeUndefined();
    expect(frames.size).toBe(0);
  });

  it("reports hover, tap and drag engagements", async () => {
    vi.useFakeTimers();
    const { band, onEngage, touchDown, touchMove, touchUp } = await createHarness();

    band.dispatchEvent(pointerEvent("pointerenter", { clientX: 400, clientY: 60 }));
    band.dispatchEvent(pointerEvent("pointerleave", {}));
    expect(onEngage).toHaveBeenCalledExactlyOnceWith({ gesture: "hover", pointer: "mouse" });

    touchDown(400, 60);
    touchUp(400, 60);
    vi.advanceTimersByTime(TOUCH_LINGER_MS);
    expect(onEngage).toHaveBeenNthCalledWith(2, { gesture: "tap", pointer: "touch" });

    touchDown(400, 60);
    touchMove(600, 60);
    touchUp(600, 60);
    expect(onEngage).toHaveBeenNthCalledWith(3, { gesture: "drag", pointer: "touch" });
  });
});
