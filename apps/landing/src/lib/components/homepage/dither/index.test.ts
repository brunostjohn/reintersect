import type { DitherFrame, DitherPreset } from "./types";
import { afterEach, describe, expect, it, vi } from "vitest";

interface HarnessOptions {
  reducedMotion?: boolean;
  preset?: Partial<DitherPreset>;
  programAvailable?: boolean;
}

const cleanup = new Set<() => void>();

afterEach(() => {
  cleanup.forEach((destroy) => {
    destroy();
  });
  cleanup.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

const createHarness = async ({
  reducedMotion = false,
  preset = {},
  programAvailable = true,
}: HarnessOptions = {}) => {
  vi.resetModules();

  const runtime = { now: 1000, frameId: 0, hidden: false, width: 1664, height: 1300 };
  const bounds = { left: 140, top: 180, right: 1524, bottom: 1240 };
  const frames = new Map<number, FrameRequestCallback>();
  const intersections: TestIntersectionObserver[] = [];
  const resizes: TestResizeObserver[] = [];
  const program = {
    render: vi.fn<(frame: DitherFrame) => void>(),
    dispose: vi.fn<() => void>(),
  };
  const createProgram = vi.fn(() => (programAvailable ? program : null));
  const onReady = vi.fn<() => void>();
  const onFallback = vi.fn<() => void>();

  vi.doMock("./program", () => ({ createDitherProgram: createProgram }));

  class TestIntersectionObserver {
    readonly callback: IntersectionObserverCallback;
    readonly options: IntersectionObserverInit | undefined;
    readonly observe = vi.fn<(element: Element) => void>();
    readonly disconnect = vi.fn<() => void>();

    constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
      this.callback = callback;
      this.options = options;
      intersections.push(this);
    }

    emit(isIntersecting: boolean) {
      this.callback(
        [{ isIntersecting }] as IntersectionObserverEntry[],
        this as unknown as IntersectionObserver,
      );
    }
  }

  class TestResizeObserver {
    readonly observe = vi.fn<(element: Element) => void>();
    readonly disconnect = vi.fn<() => void>();

    constructor(readonly callback: ResizeObserverCallback) {
      resizes.push(this);
    }
  }

  class TestMediaQueryList extends EventTarget {
    constructor(public matches: boolean) {
      super();
    }

    setMatches(matches: boolean) {
      this.matches = matches;
      this.dispatchEvent(new Event("change"));
    }
  }

  const motion = new TestMediaQueryList(reducedMotion);
  vi.stubGlobal("IntersectionObserver", TestIntersectionObserver);
  vi.stubGlobal("ResizeObserver", TestResizeObserver);
  vi.stubGlobal("matchMedia", () => motion);
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    runtime.frameId += 1;
    frames.set(runtime.frameId, callback);
    return runtime.frameId;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => {
    frames.delete(id);
  });
  vi.spyOn(document, "hidden", "get").mockImplementation(() => runtime.hidden);

  const section = document.createElement("section");
  const copy = document.createElement("p");
  copy.className = "copy";
  const aside = document.createElement("p");
  aside.className = "copy";
  const frameBox = document.createElement("div");
  const stage = document.createElement("div");
  const canvas = document.createElement("canvas");
  stage.append(canvas);
  frameBox.append(stage);
  section.append(copy, aside, frameBox);
  document.body.append(section);
  vi.spyOn(copy, "getBoundingClientRect").mockImplementation(() => new DOMRect(40, 20, 500, 120));
  vi.spyOn(aside, "getBoundingClientRect").mockImplementation(() => new DOMRect(0, 300, 100, 200));
  vi.spyOn(stage, "getBoundingClientRect").mockImplementation(
    () => new DOMRect(0, 0, runtime.width, runtime.height),
  );
  vi.spyOn(frameBox, "getBoundingClientRect").mockImplementation(
    () =>
      new DOMRect(bounds.left, bounds.top, bounds.right - bounds.left, bounds.bottom - bounds.top),
  );

  const removals = {
    document: vi.spyOn(document, "removeEventListener"),
    motion: vi.spyOn(motion, "removeEventListener"),
    canvas: vi.spyOn(canvas, "removeEventListener"),
  };
  const { createDitherField } = await import("./index");
  const { DITHER_PRESETS } = await import("./presets");
  const controller = createDitherField({
    stage,
    canvas,
    preset: { ...DITHER_PRESETS.hero, ...preset },
    avoid: ".copy",
    onReady,
    onFallback,
  });
  cleanup.add(controller.destroy);

  const intersect = (near: boolean, isIntersecting: boolean) => {
    const observer = intersections.find((item) => Boolean(item.options?.rootMargin) === near);
    if (!observer) throw new Error("Expected dither intersection observer");

    observer.emit(isIntersecting);
  };

  const frame = (milliseconds = 16) => {
    runtime.now += milliseconds;
    const pending = [...frames.values()];
    frames.clear();
    pending.forEach((callback) => {
      callback(runtime.now);
    });
  };

  const advance = (milliseconds: number) => {
    Array.from({ length: Math.ceil(milliseconds / 16) }, () => frame());
  };

  const setHidden = (hidden: boolean) => {
    runtime.hidden = hidden;
    document.dispatchEvent(new Event("visibilitychange"));
  };

  const resize = (width: number, height: number) => {
    runtime.width = width;
    runtime.height = height;
    resizes.forEach((observer) => {
      observer.callback([], observer as unknown as ResizeObserver);
    });
  };

  const lastFrame = () => program.render.mock.lastCall?.[0];

  return {
    controller,
    canvas,
    program,
    createProgram,
    onReady,
    onFallback,
    frames,
    intersections,
    resizes,
    removals,
    motion,
    setNear: (near: boolean) => intersect(true, near),
    setVisible: (visible: boolean) => intersect(false, visible),
    frame,
    advance,
    setHidden,
    resize,
    lastFrame,
  };
};

describe("dither field lifecycle", () => {
  it("draws exactly one static frame and never animates under reduced motion", async () => {
    const harness = await createHarness({ reducedMotion: true });
    harness.setNear(true);

    expect(harness.createProgram).toHaveBeenCalledOnce();
    expect(harness.program.render).toHaveBeenCalledOnce();
    expect(harness.lastFrame()).toMatchObject({
      elapsedMs: 0,
      width: 1664,
      height: 1300,
      intensity: 1,
      frame: { left: 140, top: 180, right: 1524, bottom: 1240 },
      avoid: [
        { left: -1664, top: -1300, right: 3328, bottom: 140 },
        { left: 0, top: 300, right: 100, bottom: 500 },
      ],
    });
    expect(harness.onReady).toHaveBeenCalledOnce();
    harness.setVisible(true);
    harness.advance(2000);
    expect(harness.frames.size).toBe(0);
    expect(harness.program.render).toHaveBeenCalledOnce();
  });

  it("prepares within the near margin, draws before visibility, and drifts once visible", async () => {
    const harness = await createHarness();
    harness.setNear(true);

    expect(harness.program.render).toHaveBeenCalledOnce();
    expect(harness.onReady).toHaveBeenCalledOnce();
    expect(harness.frames.size).toBe(0);
    harness.setVisible(true);
    expect(harness.frames.size).toBe(1);
    harness.advance(336);
    expect(harness.program.render.mock.calls.length).toBeGreaterThan(1);
    expect(harness.lastFrame()?.elapsedMs).toBe(320);
  });

  it("draws at most once per frame interval while drifting", async () => {
    const harness = await createHarness();
    harness.setNear(true);
    harness.setVisible(true);
    harness.frame();

    harness.advance(64);
    expect(harness.program.render).toHaveBeenCalledTimes(3);
  });

  it("keeps a single program across repeated near intersections", async () => {
    const harness = await createHarness();
    harness.setNear(true);
    harness.setNear(false);
    harness.setNear(true);

    expect(harness.createProgram).toHaveBeenCalledOnce();
  });

  it.each(["offscreen", "hidden", "suspended"] as const)(
    "pauses while %s and resumes without adding the time spent away",
    async (reason) => {
      const harness = await createHarness();
      harness.setNear(true);
      harness.setVisible(true);
      harness.advance(336);
      expect(harness.lastFrame()?.elapsedMs).toBe(320);

      if (reason === "offscreen") harness.setVisible(false);
      if (reason === "hidden") harness.setHidden(true);
      if (reason === "suspended") harness.controller.setSuspended(true);
      expect(harness.frames.size).toBe(0);
      const rendered = harness.program.render.mock.calls.length;
      harness.advance(5000);
      expect(harness.program.render).toHaveBeenCalledTimes(rendered);

      if (reason === "offscreen") harness.setVisible(true);
      if (reason === "hidden") harness.setHidden(false);
      if (reason === "suspended") harness.controller.setSuspended(false);
      expect(harness.frames.size).toBe(1);
      harness.advance(176);
      expect(harness.lastFrame()?.elapsedMs).toBe(480);
    },
  );

  it("clamps a delayed frame to the maximum delta", async () => {
    const harness = await createHarness();
    harness.setNear(true);
    harness.setVisible(true);
    harness.frame();

    harness.frame(400);
    expect(harness.lastFrame()?.elapsedMs).toBe(100);
  });

  it("re-renders one frame on resize while paused", async () => {
    const harness = await createHarness();
    harness.setNear(true);
    expect(harness.program.render).toHaveBeenCalledOnce();

    harness.resize(1200, 900);
    expect(harness.program.render).toHaveBeenCalledTimes(2);
    expect(harness.lastFrame()).toMatchObject({ elapsedMs: 0, width: 1200, height: 900 });
    expect(harness.frames.size).toBe(0);
  });

  it("never schedules animation for a static preset", async () => {
    const harness = await createHarness({ preset: { speed: 0 } });
    harness.setNear(true);
    harness.setVisible(true);

    harness.advance(500);
    expect(harness.frames.size).toBe(0);
    expect(harness.program.render).toHaveBeenCalledOnce();
    harness.resize(1200, 900);
    expect(harness.program.render).toHaveBeenCalledTimes(2);
  });

  it("eases the light toward its idle level and stops once settled", async () => {
    const harness = await createHarness({ preset: { speed: 0, idle: 0.25 } });
    harness.setNear(true);
    harness.setVisible(true);
    expect(harness.frames.size).toBe(0);

    harness.controller.setLit(false);
    expect(harness.frames.size).toBe(1);
    harness.advance(320);
    const midway = harness.lastFrame()?.intensity ?? 0;
    expect(midway).toBeLessThan(1);
    expect(midway).toBeGreaterThan(0.25);
    harness.advance(4000);
    expect(harness.lastFrame()?.intensity).toBe(0.25);
    expect(harness.frames.size).toBe(0);
  });

  it("jumps the light to its target and redraws once under reduced motion", async () => {
    const harness = await createHarness({ reducedMotion: true, preset: { idle: 0.25 } });
    harness.setNear(true);
    expect(harness.program.render).toHaveBeenCalledOnce();

    harness.controller.setLit(false);
    expect(harness.program.render).toHaveBeenCalledTimes(2);
    expect(harness.lastFrame()?.intensity).toBe(0.25);
    expect(harness.frames.size).toBe(0);
  });

  it("draws the ordered screen with no find patch by default", async () => {
    const harness = await createHarness();
    harness.setNear(true);

    expect(harness.lastFrame()).toMatchObject({ order: 1, find: null });
  });

  it("redraws once for a new order or find patch while the field is still", async () => {
    const harness = await createHarness();
    harness.setNear(true);
    expect(harness.program.render).toHaveBeenCalledOnce();

    harness.controller.setOrder(0.3);
    expect(harness.program.render).toHaveBeenCalledTimes(2);
    expect(harness.lastFrame()).toMatchObject({ order: 0.3, find: null });
    harness.controller.setFind({ x: 0.42, strength: 1 });
    expect(harness.program.render).toHaveBeenCalledTimes(3);
    expect(harness.lastFrame()).toMatchObject({ order: 0.3, find: { x: 0.42, strength: 1 } });
    harness.controller.setOrder(0.3);
    harness.controller.setFind({ x: 0.42, strength: 1 });
    expect(harness.program.render).toHaveBeenCalledTimes(3);
    expect(harness.frames.size).toBe(0);
  });

  it("clamps order and find strength to the unit range", async () => {
    const harness = await createHarness();
    harness.setNear(true);

    harness.controller.setOrder(-2);
    expect(harness.lastFrame()?.order).toBe(0);
    harness.controller.setFind({ x: 1.2, strength: 3 });
    expect(harness.lastFrame()?.find).toEqual({ x: 1.2, strength: 1 });
  });

  it("carries order and find on the running loop without a second animation frame", async () => {
    const harness = await createHarness();
    harness.setNear(true);
    harness.setVisible(true);
    harness.frame();
    const rendered = harness.program.render.mock.calls.length;

    harness.controller.setOrder(0);
    harness.controller.setFind({ x: 0.6, strength: 0.5 });
    expect(harness.program.render).toHaveBeenCalledTimes(rendered);
    expect(harness.frames.size).toBe(1);
    harness.advance(48);
    expect(harness.lastFrame()).toMatchObject({ order: 0, find: { x: 0.6, strength: 0.5 } });
    expect(harness.frames.size).toBe(1);
  });

  it("holds a static ordered frame under reduced motion", async () => {
    const harness = await createHarness({ reducedMotion: true });
    harness.setNear(true);

    harness.controller.setOrder(0);
    expect(harness.lastFrame()?.order).toBe(1);
    harness.controller.setFind({ x: 0.5, strength: 1 });
    expect(harness.lastFrame()).toMatchObject({ order: 1, find: { x: 0.5, strength: 1 } });
    harness.setVisible(true);
    harness.advance(500);
    expect(harness.frames.size).toBe(0);
  });

  it("settles a noisy field into order when reduced motion turns on", async () => {
    const harness = await createHarness();
    harness.setNear(true);
    harness.setVisible(true);
    harness.controller.setOrder(0);
    harness.advance(48);
    expect(harness.lastFrame()?.order).toBe(0);

    harness.motion.setMatches(true);
    expect(harness.lastFrame()?.order).toBe(1);
    expect(harness.frames.size).toBe(0);
  });

  it("keeps the stand-in when WebGL2 is unavailable and never retries", async () => {
    const harness = await createHarness({ programAvailable: false });
    harness.setNear(true);

    expect(harness.onFallback).toHaveBeenCalledOnce();
    expect(harness.onReady).not.toHaveBeenCalled();
    harness.setVisible(true);
    harness.setNear(true);
    harness.advance(200);
    expect(harness.createProgram).toHaveBeenCalledOnce();
    expect(harness.frames.size).toBe(0);
  });

  it("falls back when program creation throws", async () => {
    const harness = await createHarness();
    harness.createProgram.mockImplementationOnce(() => {
      throw new Error("Shader failed");
    });
    harness.setNear(true);

    expect(harness.onFallback).toHaveBeenCalledOnce();
    expect(harness.onReady).not.toHaveBeenCalled();
  });

  it("falls back and disposes the program when a frame fails to render", async () => {
    const harness = await createHarness();
    harness.setNear(true);
    harness.setVisible(true);
    harness.program.render.mockImplementationOnce(() => {
      throw new Error("Renderer unavailable");
    });

    harness.advance(64);
    expect(harness.onFallback).toHaveBeenCalledOnce();
    expect(harness.program.dispose).toHaveBeenCalledOnce();
    expect(harness.frames.size).toBe(0);
    const rendered = harness.program.render.mock.calls.length;
    harness.setVisible(true);
    harness.advance(200);
    expect(harness.program.render).toHaveBeenCalledTimes(rendered);
  });

  it("restores the fallback and disposes the program after WebGL context loss", async () => {
    const harness = await createHarness();
    harness.setNear(true);
    harness.setVisible(true);
    harness.frame();
    const event = new Event("webglcontextlost", { cancelable: true });
    harness.canvas.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(harness.onFallback).toHaveBeenCalledOnce();
    expect(harness.program.dispose).toHaveBeenCalledOnce();
    expect(harness.frames.size).toBe(0);
    harness.setNear(true);
    harness.setVisible(true);
    harness.advance(200);
    expect(harness.createProgram).toHaveBeenCalledOnce();
  });

  it("stops drifting when reduced motion is enabled and resumes when it is disabled", async () => {
    const harness = await createHarness();
    harness.setNear(true);
    harness.setVisible(true);
    harness.frame();
    expect(harness.frames.size).toBe(1);

    harness.motion.setMatches(true);
    expect(harness.frames.size).toBe(0);
    expect(harness.program.dispose).not.toHaveBeenCalled();
    harness.motion.setMatches(false);
    expect(harness.frames.size).toBe(1);
  });

  it("cancels animation, disconnects observers, and removes listeners on destruction", async () => {
    const harness = await createHarness();
    harness.setNear(true);
    harness.setVisible(true);
    harness.frame();
    expect(harness.frames.size).toBe(1);

    harness.controller.destroy();
    expect(harness.frames.size).toBe(0);
    expect(harness.program.dispose).toHaveBeenCalledOnce();
    harness.intersections.forEach((observer) => {
      expect(observer.disconnect).toHaveBeenCalledOnce();
    });
    harness.resizes.forEach((observer) => {
      expect(observer.disconnect).toHaveBeenCalledOnce();
    });
    expect(harness.removals.document).toHaveBeenCalledWith(
      "visibilitychange",
      expect.any(Function),
    );
    expect(harness.removals.motion).toHaveBeenCalledWith("change", expect.any(Function));
    expect(harness.removals.canvas).toHaveBeenCalledWith("webglcontextlost", expect.any(Function));
    harness.canvas.dispatchEvent(new Event("webglcontextlost", { cancelable: true }));
    expect(harness.onFallback).not.toHaveBeenCalled();
    harness.setNear(true);
    expect(harness.createProgram).toHaveBeenCalledOnce();
  });
});
