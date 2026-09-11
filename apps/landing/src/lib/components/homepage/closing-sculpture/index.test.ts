import type { SculptureFrame } from "./types";
import { afterEach, describe, expect, it, vi } from "vitest";

interface HarnessOptions {
  reducedMotion?: boolean;
  holdAssembly?: boolean;
}

const cleanup = new Set<() => void>();
const pendingImports = new Set<() => void>();

afterEach(async () => {
  cleanup.forEach((destroy) => {
    destroy();
  });
  pendingImports.forEach((resolve) => {
    resolve();
  });
  await vi.dynamicImportSettled();
  cleanup.clear();
  pendingImports.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

const createHarness = async ({
  reducedMotion = false,
  holdAssembly = false,
}: HarnessOptions = {}) => {
  vi.resetModules();

  const runtime = { now: 1000, frameId: 0, hidden: false, scrollY: 800 };
  const frames = new Map<number, FrameRequestCallback>();
  const intersections: TestIntersectionObserver[] = [];
  const resizes: TestResizeObserver[] = [];
  const scene = {
    render: vi.fn<(frame: SculptureFrame) => boolean>().mockReturnValue(false),
    dispose: vi.fn<() => void>(),
  };
  const createScene = vi.fn(() => scene);
  const onReady = vi.fn<() => void>();
  const onFallback = vi.fn<() => void>();
  const imported = { resolve: () => {} };
  const importGate = new Promise<void>((resolve) => {
    imported.resolve = resolve;
    pendingImports.add(resolve);
  });

  vi.doMock("./scene", async () => {
    await importGate;
    return { createSculptureScene: createScene };
  });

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
  const pointer = new TestMediaQueryList(true);
  vi.stubGlobal("IntersectionObserver", TestIntersectionObserver);
  vi.stubGlobal("ResizeObserver", TestResizeObserver);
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
  vi.spyOn(window, "innerWidth", "get").mockReturnValue(1440);
  vi.spyOn(window, "innerHeight", "get").mockReturnValue(800);
  vi.spyOn(window, "scrollY", "get").mockImplementation(() => runtime.scrollY);
  vi.spyOn(document.documentElement, "scrollHeight", "get").mockReturnValue(2400);

  const interactionRoot = document.createElement("section");
  const stage = document.createElement("div");
  const canvas = document.createElement("canvas");
  const input = document.createElement("input");
  stage.append(canvas);
  interactionRoot.append(stage, input);
  document.body.append(interactionRoot);
  vi.spyOn(stage, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 520, 560));
  vi.spyOn(interactionRoot, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 1000, 600));

  const removals = {
    window: vi.spyOn(window, "removeEventListener"),
    document: vi.spyOn(document, "removeEventListener"),
    motion: vi.spyOn(motion, "removeEventListener"),
    interaction: vi.spyOn(interactionRoot, "removeEventListener"),
    canvas: vi.spyOn(canvas, "removeEventListener"),
  };
  const { createClosingSculpture } = await import("./index");
  const controller = createClosingSculpture({
    stage,
    canvas,
    interactionRoot,
    holdAssembly,
    onReady,
    onFallback,
  });
  cleanup.add(controller.destroy);

  const intersect = (near: boolean, isIntersecting: boolean) => {
    const observer = intersections.find((item) => Boolean(item.options?.rootMargin) === near);
    if (!observer) throw new Error("Expected sculpture intersection observer");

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

  const releaseImport = async (expected: "ready" | "fallback" | "skipped" = "ready") => {
    imported.resolve();
    if (expected === "skipped") {
      await vi.dynamicImportSettled();
      return;
    }

    await vi.waitFor(() => {
      expect(expected === "ready" ? onReady : onFallback).toHaveBeenCalledOnce();
    });
  };

  const setHidden = (hidden: boolean) => {
    runtime.hidden = hidden;
    document.dispatchEvent(new Event("visibilitychange"));
  };

  const movePointer = (clientX: number, clientY: number) => {
    const event = new MouseEvent("pointermove", { clientX, clientY, bubbles: true });
    Object.defineProperty(event, "pointerType", { value: "mouse" });
    interactionRoot.dispatchEvent(event);
  };

  const setScrollY = (scrollY: number) => {
    runtime.scrollY = scrollY;
    window.dispatchEvent(new Event("scroll"));
  };

  const wheel = (deltaY: number) => {
    const event = new WheelEvent("wheel", { deltaY, bubbles: true, cancelable: true });
    interactionRoot.dispatchEvent(event);
    return event;
  };

  const touch = (type: "touchstart" | "touchmove", clientY: number) => {
    const event = new TouchEvent(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, "touches", {
      value: { item: (index: number) => (index === 0 ? { clientY } : null) },
    });
    interactionRoot.dispatchEvent(event);
    return event;
  };

  return {
    scene,
    createScene,
    controller,
    onReady,
    onFallback,
    intersections,
    resizes,
    removals,
    motion,
    canvas,
    input,
    interactionRoot,
    frames,
    frame,
    advance,
    releaseImport,
    setHidden,
    movePointer,
    setScrollY,
    wheel,
    touch,
    setNear: (near: boolean) => intersect(true, near),
    setVisible: (visible: boolean) => intersect(false, visible),
    lastFrame: () => scene.render.mock.lastCall?.[0],
  };
};

describe("closing sculpture lifecycle", () => {
  it("keeps the static fallback without creating graphics for reduced motion", async () => {
    const harness = await createHarness({ reducedMotion: true });
    harness.setNear(true);
    harness.setVisible(true);
    await harness.releaseImport("skipped");
    harness.advance(2000);

    expect(harness.createScene).not.toHaveBeenCalled();
    expect(harness.onReady).not.toHaveBeenCalled();
    expect(harness.frames.size).toBe(0);
  });

  it("uses the settled sculpture when loading finishes after it becomes visible", async () => {
    const harness = await createHarness();
    harness.setNear(true);
    harness.setVisible(true);
    harness.advance(2000);
    expect(harness.onReady).not.toHaveBeenCalled();

    await harness.releaseImport();
    expect(harness.createScene).toHaveBeenCalledOnce();
    expect(harness.lastFrame()).toMatchObject({
      elapsedMs: 1600,
      width: 520,
      height: 560,
      compact: false,
    });
    expect(harness.onReady).toHaveBeenCalledOnce();
    harness.frame();
    const rendered = harness.scene.render.mock.calls.length;
    harness.advance(2000);
    expect(harness.scene.render).toHaveBeenCalledTimes(rendered);
    expect(harness.frames.size).toBe(0);
  });

  it("plays one 1600ms entrance after preparation and then stops requesting frames", async () => {
    const harness = await createHarness();
    harness.setNear(true);
    await harness.releaseImport();
    expect(harness.frames.size).toBe(0);
    expect(harness.lastFrame()?.elapsedMs).toBe(0);

    harness.setVisible(true);
    harness.frame();
    harness.advance(1600);
    expect(harness.lastFrame()?.elapsedMs).toBe(1600);
    expect(harness.frames.size).toBe(0);
    const rendered = harness.scene.render.mock.calls.length;
    harness.advance(2000);
    expect(harness.scene.render).toHaveBeenCalledTimes(rendered);

    harness.setVisible(false);
    harness.setVisible(true);
    harness.frame();
    expect(harness.lastFrame()?.elapsedMs).toBe(1600);
    expect(harness.onReady).toHaveBeenCalledOnce();
    expect(harness.frames.size).toBe(0);
  });

  it("holds the scattered entrance until assemble() is called", async () => {
    const harness = await createHarness({ holdAssembly: true });
    harness.setNear(true);
    harness.setVisible(true);
    await harness.releaseImport();
    expect(harness.lastFrame()?.elapsedMs).toBe(0);

    harness.frame();
    harness.advance(800);
    expect(harness.lastFrame()?.elapsedMs).toBe(0);
    expect(harness.frames.size).toBe(0);
    harness.movePointer(500, 300);
    expect(harness.frames.size).toBe(0);

    harness.controller.assemble();
    harness.frame();
    harness.advance(1600);
    expect(harness.lastFrame()?.elapsedMs).toBe(1600);
    expect(harness.frames.size).toBe(0);

    harness.movePointer(500, 300);
    harness.frame();
    expect(harness.lastFrame()?.pointerActive).toBe(true);
  });

  it("plays the settle once ready when assemble() arrives while the scene is still loading", async () => {
    const harness = await createHarness({ holdAssembly: true });
    harness.setNear(true);
    harness.setVisible(true);
    harness.controller.assemble();
    await harness.releaseImport();
    expect(harness.lastFrame()?.elapsedMs).toBe(0);

    harness.frame();
    harness.advance(1600);
    expect(harness.lastFrame()?.elapsedMs).toBe(1600);
    expect(harness.frames.size).toBe(0);
  });

  it.each(["offscreen", "hidden", "suspended"] as const)(
    "pauses while %s and resumes without adding the time spent away",
    async (reason) => {
      const harness = await createHarness();
      harness.setNear(true);
      await harness.releaseImport();
      harness.setVisible(true);
      harness.frame();
      harness.advance(320);
      expect(harness.lastFrame()?.elapsedMs).toBe(320);
      const rendered = harness.scene.render.mock.calls.length;
      const pause = {
        offscreen: (paused: boolean) => harness.setVisible(!paused),
        hidden: harness.setHidden,
        suspended: harness.controller.setSuspended,
      }[reason];
      if (!pause) throw new Error("Expected sculpture pause source");

      pause(true);
      harness.advance(5000);
      expect(harness.scene.render).toHaveBeenCalledTimes(rendered);
      expect(harness.frames.size).toBe(0);
      pause(false);
      harness.frame();
      expect(harness.lastFrame()?.elapsedMs).toBe(320);
      harness.advance(160);
      expect(harness.lastFrame()?.elapsedMs).toBe(480);
    },
  );

  it("keeps the entrance duration when an active frame is delayed", async () => {
    const harness = await createHarness();
    harness.setNear(true);
    await harness.releaseImport();
    harness.setVisible(true);
    harness.frame();
    harness.frame(400);
    expect(harness.lastFrame()?.elapsedMs).toBe(400);

    harness.advance(1200);
    expect(harness.lastFrame()?.elapsedMs).toBe(1600);
    expect(harness.frames.size).toBe(0);
  });

  it("keeps rendering moving pebbles until the scene reports that they have settled", async () => {
    const harness = await createHarness();
    harness.setNear(true);
    harness.setVisible(true);
    await harness.releaseImport();
    harness.scene.render.mockReturnValue(true);
    harness.frame();
    expect(harness.frames.size).toBe(1);
    harness.frame();
    expect(harness.frames.size).toBe(1);
    expect(harness.lastFrame()?.elapsedMs).toBe(1600);

    harness.scene.render.mockReturnValue(false);
    harness.frame();
    expect(harness.frames.size).toBe(0);
    const rendered = harness.scene.render.mock.calls.length;
    harness.advance(320);
    expect(harness.scene.render).toHaveBeenCalledTimes(rendered);
  });

  it("delivers a native scroll impulse once without also counting its wheel gesture", async () => {
    const harness = await createHarness();
    harness.setNear(true);
    harness.setVisible(true);
    await harness.releaseImport();
    harness.frame();
    const gesture = harness.wheel(60);
    expect(gesture.defaultPrevented).toBe(false);
    expect(harness.frames.size).toBe(0);

    harness.scene.render.mockReturnValueOnce(true);
    harness.setScrollY(860);
    harness.frame();
    expect(harness.lastFrame()?.scrollDelta).toBe(60);
    harness.frame();
    expect(harness.lastFrame()?.scrollDelta).toBe(0);
    expect(harness.frames.size).toBe(0);
    harness.setScrollY(860);
    expect(harness.frames.size).toBe(0);
  });

  it.each(["offscreen", "focused"] as const)(
    "ignores scroll and boundary gestures while %s",
    async (reason) => {
      const harness = await createHarness();
      harness.setNear(true);
      harness.setVisible(true);
      await harness.releaseImport();
      harness.frame();
      if (reason === "offscreen") harness.setVisible(false);
      else harness.input.focus();

      harness.frame();
      const rendered = harness.scene.render.mock.calls.length;
      harness.setScrollY(1600);
      const gesture = harness.wheel(40);
      expect(gesture.defaultPrevented).toBe(false);
      harness.advance(320);
      expect(harness.scene.render).toHaveBeenCalledTimes(rendered);
      expect(harness.frames.size).toBe(0);

      harness.input.blur();
      harness.setVisible(true);
      harness.frame();
      expect(harness.lastFrame()?.scrollDelta).toBe(0);
      harness.setScrollY(1580);
      harness.frame();
      expect(harness.lastFrame()?.scrollDelta).toBe(-20);
    },
  );

  it.each(["wheel", "touch"] as const)(
    "delivers one %s impulse at the page boundary without preventing native input",
    async (kind) => {
      const harness = await createHarness();
      harness.setScrollY(1600);
      harness.setNear(true);
      harness.setVisible(true);
      await harness.releaseImport();
      harness.frame();
      harness.scene.render.mockReturnValueOnce(true);
      if (kind === "touch") {
        expect(harness.touch("touchstart", 300).defaultPrevented).toBe(false);
      }

      const gesture = kind === "wheel" ? harness.wheel(36) : harness.touch("touchmove", 264);

      expect(gesture.defaultPrevented).toBe(false);
      expect(window.scrollY).toBe(1600);
      harness.frame();
      expect(harness.lastFrame()?.scrollDelta).toBe(36);
      harness.frame();
      expect(harness.lastFrame()?.scrollDelta).toBe(0);
      expect(harness.frames.size).toBe(0);
    },
  );

  it("clears the local hover interaction on pointer leave and form focus", async () => {
    const harness = await createHarness();
    harness.setNear(true);
    harness.setVisible(true);
    await harness.releaseImport();
    harness.movePointer(390, 140);
    harness.frame();
    expect(harness.lastFrame()).toMatchObject({
      pointerCanvasX: 0.5,
      pointerCanvasY: -0.5,
      pointerActive: true,
    });

    harness.interactionRoot.dispatchEvent(new Event("pointerleave"));
    harness.frame();
    expect(harness.lastFrame()?.pointerActive).toBe(false);
    harness.movePointer(260, 280);
    harness.frame();
    expect(harness.lastFrame()?.pointerActive).toBe(true);
    harness.input.focus();
    harness.frame();
    harness.movePointer(390, 140);
    harness.frame();
    expect(harness.lastFrame()).toMatchObject({
      pointerCanvasX: 0,
      pointerCanvasY: 0,
      pointerActive: false,
    });
  });

  it("freezes parallax while the waitlist has focus and resumes after focus leaves", async () => {
    const harness = await createHarness();
    harness.setNear(true);
    harness.setVisible(true);
    await harness.releaseImport();
    harness.movePointer(900, 100);
    harness.frame();
    const beforeFocus = harness.lastFrame();
    expect(beforeFocus?.pointerX).toBeGreaterThan(0);

    harness.input.focus();
    harness.movePointer(100, 500);
    harness.interactionRoot.dispatchEvent(new Event("pointerleave"));
    harness.advance(320);
    expect(harness.lastFrame()).toMatchObject({
      pointerX: beforeFocus?.pointerX,
      pointerY: beforeFocus?.pointerY,
    });
    expect(harness.frames.size).toBe(0);

    harness.input.blur();
    harness.movePointer(100, 500);
    harness.frame();
    expect(harness.lastFrame()?.pointerX).toBeLessThan(beforeFocus?.pointerX ?? 0);
  });

  it.each(["preparation", "animation"])(
    "restores the fallback if rendering fails during %s",
    async (phase) => {
      const harness = await createHarness();
      harness.setNear(true);
      if (phase === "animation") await harness.releaseImport();

      harness.scene.render.mockImplementationOnce(() => {
        throw new Error("Renderer unavailable");
      });
      harness.setVisible(true);
      await harness.releaseImport(phase === "preparation" ? "fallback" : "ready");
      harness.frame();
      expect(harness.onFallback).toHaveBeenCalledOnce();
      expect(harness.scene.dispose).toHaveBeenCalledOnce();
      expect(harness.frames.size).toBe(0);
      expect(harness.onReady).toHaveBeenCalledTimes(phase === "preparation" ? 0 : 1);
      const rendered = harness.scene.render.mock.calls.length;
      harness.movePointer(900, 100);
      harness.setVisible(true);
      harness.advance(2000);
      expect(harness.scene.render).toHaveBeenCalledTimes(rendered);
    },
  );

  it("restores the fallback and disposes graphics after WebGL context loss", async () => {
    const harness = await createHarness();
    harness.setNear(true);
    await harness.releaseImport();
    harness.setVisible(true);
    harness.frame();
    const event = new Event("webglcontextlost", { cancelable: true });
    harness.canvas.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(harness.onFallback).toHaveBeenCalledOnce();
    expect(harness.scene.dispose).toHaveBeenCalledOnce();
    expect(harness.frames.size).toBe(0);
    harness.setVisible(true);
    harness.advance(2000);
    expect(harness.createScene).toHaveBeenCalledOnce();
  });

  it("releases graphics and restores the fallback when reduced motion is enabled", async () => {
    const harness = await createHarness();
    harness.setNear(true);
    await harness.releaseImport();
    harness.setVisible(true);
    harness.frame();
    harness.motion.setMatches(true);

    expect(harness.onFallback).toHaveBeenCalledOnce();
    expect(harness.scene.dispose).toHaveBeenCalledOnce();
    expect(harness.frames.size).toBe(0);
    const rendered = harness.scene.render.mock.calls.length;
    harness.movePointer(900, 100);
    harness.advance(2000);
    expect(harness.scene.render).toHaveBeenCalledTimes(rendered);
  });

  it("cancels animation, disconnects observers, and removes listeners on destruction", async () => {
    const harness = await createHarness();
    harness.setNear(true);
    await harness.releaseImport();
    harness.setVisible(true);
    harness.frame();
    expect(harness.frames.size).toBe(1);

    harness.controller.destroy();
    expect(harness.frames.size).toBe(0);
    expect(harness.scene.dispose).toHaveBeenCalledOnce();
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
    expect(harness.removals.window).toHaveBeenCalledWith("scroll", expect.any(Function));
    [
      "pointermove",
      "pointerleave",
      "focusin",
      "focusout",
      "wheel",
      "touchstart",
      "touchmove",
      "touchend",
      "touchcancel",
    ].forEach((name) => {
      expect(harness.removals.interaction).toHaveBeenCalledWith(name, expect.any(Function));
    });
    expect(harness.removals.canvas).toHaveBeenCalledWith("webglcontextlost", expect.any(Function));
    harness.motion.setMatches(true);
    harness.canvas.dispatchEvent(new Event("webglcontextlost"));
    expect(harness.onFallback).not.toHaveBeenCalled();
  });

  it("does not construct graphics when the pending import resolves after destruction", async () => {
    const harness = await createHarness();
    harness.setNear(true);
    harness.setVisible(true);
    harness.controller.destroy();
    await harness.releaseImport("skipped");

    expect(harness.createScene).not.toHaveBeenCalled();
    expect(harness.onReady).not.toHaveBeenCalled();
    expect(harness.onFallback).not.toHaveBeenCalled();
    expect(harness.frames.size).toBe(0);
  });
});
