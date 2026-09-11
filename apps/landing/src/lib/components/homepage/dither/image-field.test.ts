import type { OrnamentEngagement } from "$lib/components/homepage/feature-types";
import type { DitherImageFrame, DitherImageMotion, DitherImageSource } from "./types";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TOUCH_LINGER_MS } from "$lib/components/homepage/touch-gesture";

interface HarnessOptions {
  reducedMotion?: boolean;
  finePointer?: boolean;
  motion?: DitherImageMotion;
  source?: DitherImageSource;
  programAvailable?: boolean;
  decodeFails?: boolean;
}

const cleanup = new Set<() => void>();

const PORTRAIT_SOURCE: DitherImageSource = {
  kind: "picture",
  sizes: "300px",
  picture: {
    sources: { avif: "/portrait.avif 640w", jpeg: "/portrait.jpg 640w" },
    img: { src: "/portrait.jpg", w: 640, h: 640 },
  },
};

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

const flush = async () => {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
};

interface PointerInit {
  clientX: number;
  clientY: number;
  pointerType?: string;
  pointerId?: number;
}

const pointerEvent = (type: string, init: PointerInit) => {
  const event = new MouseEvent(type, { clientX: init.clientX, clientY: init.clientY });
  Object.defineProperty(event, "pointerType", { value: init.pointerType ?? "mouse" });
  Object.defineProperty(event, "pointerId", { value: init.pointerId ?? 1 });
  return event;
};

const hover = (clientX: number, clientY: number, pointerType?: string) => {
  window.dispatchEvent(
    pointerEvent("pointermove", { clientX: clientX + 1, clientY: clientY + 1, pointerType }),
  );
  window.dispatchEvent(pointerEvent("pointermove", { clientX, clientY, pointerType }));
};

const scrollUnder = (clientX: number, clientY: number) => {
  window.dispatchEvent(new Event("scroll"));
  hover(clientX, clientY);
};

const scroll = () => {
  window.dispatchEvent(new Event("scroll"));
};

const AWAY = { x: 900, y: 900 };

const TOUCH_POINTER_ID = 7;

const createHarness = async ({
  reducedMotion = false,
  finePointer = true,
  motion = "light",
  source = { kind: "flat" },
  programAvailable = true,
  decodeFails = false,
}: HarnessOptions = {}) => {
  vi.resetModules();

  const runtime = { now: 1000, frameId: 0, hidden: false, width: 400, height: 400, top: 50 };
  const frames = new Map<number, FrameRequestCallback>();
  const intersections: TestIntersectionObserver[] = [];
  const program = {
    render: vi.fn<(frame: DitherImageFrame) => void>(),
    dispose: vi.fn<() => void>(),
  };
  const createProgram = vi.fn(() => (programAvailable ? program : null));
  const onReady = vi.fn<() => void>();
  const onFallback = vi.fn<() => void>();
  const onEngage = vi.fn<(engagement: OrnamentEngagement) => void>();
  const images: HTMLImageElement[] = [];

  vi.doMock("./image-program", () => ({ createDitherImageProgram: createProgram }));

  class TestIntersectionObserver {
    readonly observe = vi.fn<(element: Element) => void>();
    readonly disconnect = vi.fn<() => void>();

    constructor(
      readonly callback: IntersectionObserverCallback,
      readonly options?: IntersectionObserverInit,
    ) {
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

    constructor(readonly callback: ResizeObserverCallback) {}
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

  function TestImage() {
    const image = document.createElement("img");
    image.decode = () =>
      decodeFails ? Promise.reject(new Error("decode failed")) : Promise.resolve();
    images.push(image);
    return image;
  }

  const motionQuery = new TestMediaQueryList(reducedMotion);
  const pointerQuery = new TestMediaQueryList(finePointer);
  vi.stubGlobal("IntersectionObserver", TestIntersectionObserver);
  vi.stubGlobal("ResizeObserver", TestResizeObserver);
  vi.stubGlobal("Image", TestImage);
  vi.stubGlobal("matchMedia", (query: string) =>
    query.includes("prefers-reduced-motion") ? motionQuery : pointerQuery,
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

  const surface = document.createElement("div");
  const stage = document.createElement("div");
  const canvas = document.createElement("canvas");
  const capturePointer = vi.fn<(pointerId: number) => void>();
  const releasePointer = vi.fn<(pointerId: number) => void>();
  stage.append(canvas);
  surface.append(stage);
  document.body.append(surface);
  Object.assign(surface, {
    setPointerCapture: capturePointer,
    releasePointerCapture: releasePointer,
  });
  vi.spyOn(stage, "getBoundingClientRect").mockImplementation(
    () => new DOMRect(100, runtime.top, runtime.width, runtime.height),
  );

  const { createDitherImageField } = await import("./image-field");
  const { DITHER_IMAGE_PRESETS } = await import("./image-presets");
  const preset = DITHER_IMAGE_PRESETS.portrait;
  const controller = createDitherImageField({
    stage,
    canvas,
    preset,
    source,
    motion,
    onReady,
    onFallback,
    onEngage,
  });
  cleanup.add(controller.destroy);

  const intersect = (near: boolean, isIntersecting: boolean) => {
    const observer = intersections.find((item) => Boolean(item.options?.rootMargin) === near);
    if (!observer) throw new Error("Expected dither intersection observer");

    observer.emit(isIntersecting);
  };

  const arrive = async () => {
    intersect(true, true);
    await flush();
    intersect(false, true);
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

  const finger = (type: string, clientX: number, clientY: number) => {
    surface.dispatchEvent(
      pointerEvent(type, { clientX, clientY, pointerType: "touch", pointerId: TOUCH_POINTER_ID }),
    );
  };
  const touchDown = (clientX: number, clientY: number) => {
    finger("pointerdown", clientX, clientY);
  };
  const touchMove = (clientX: number, clientY: number) => {
    finger("pointermove", clientX, clientY);
  };
  const touchUp = (clientX: number, clientY: number) => {
    finger("pointerup", clientX, clientY);
  };
  const touchCancel = () => {
    finger("pointercancel", 0, 0);
  };

  const lastLight = () => program.render.mock.lastCall?.[0].light;
  const lastFrame = () => program.render.mock.lastCall?.[0];
  const lensVars = () => ({
    x: surface.style.getPropertyValue("--dither-light-x"),
    y: surface.style.getPropertyValue("--dither-light-y"),
    outer: surface.style.getPropertyValue("--dither-lens"),
    core: surface.style.getPropertyValue("--dither-lens-core"),
    open: surface.style.getPropertyValue("--dither-open"),
  });

  return {
    surface,
    stage,
    canvas,
    preset,
    controller,
    program,
    createProgram,
    onReady,
    onFallback,
    onEngage,
    images,
    frames,
    runtime,
    motionQuery,
    intersections,
    intersect,
    arrive,
    runFrames,
    capturePointer,
    touchDown,
    touchMove,
    touchUp,
    touchCancel,
    lastLight,
    lastFrame,
    lensVars,
  };
};

describe("dither image field preparation", () => {
  it("prepares a flat field when near, draws once at the resting light, and reports ready", async () => {
    const { createProgram, program, onReady, images, frames, intersect } = await createHarness();

    expect(createProgram).not.toHaveBeenCalled();

    intersect(true, true);
    await flush();
    expect(images).toHaveLength(0);
    expect(createProgram).toHaveBeenCalledWith(expect.objectContaining({ image: null }));
    expect(onReady).toHaveBeenCalledOnce();
    expect(program.render).toHaveBeenCalledOnce();
    expect(program.render.mock.lastCall?.[0]).toMatchObject({
      width: 400,
      height: 400,
      light: { x: 140, y: 100 },
    });
    expect(frames.size).toBe(0);
  });

  it("decodes an image source before creating the program", async () => {
    const { createProgram, images, onReady, intersect } = await createHarness({
      source: PORTRAIT_SOURCE,
    });

    intersect(true, true);
    await flush();
    expect(images).toHaveLength(1);
    expect(images[0]?.getAttribute("src")).toBe("/portrait.jpg");
    expect(images[0]?.decoding).toBe("async");
    expect(images[0]?.parentElement?.tagName).toBe("PICTURE");
    expect(
      Array.from(images[0]?.parentElement?.querySelectorAll("source") ?? []).map((source) => [
        source.type,
        source.srcset,
        source.sizes,
      ]),
    ).toEqual([
      ["image/avif", "/portrait.avif 640w", "300px"],
      ["image/jpeg", "/portrait.jpg 640w", "300px"],
    ]);
    expect(createProgram).toHaveBeenCalledWith(expect.objectContaining({ image: images[0] }));
    expect(onReady).toHaveBeenCalledOnce();
  });

  it("falls back when the image cannot decode or WebGL2 is missing", async () => {
    const failing = await createHarness({
      source: PORTRAIT_SOURCE,
      decodeFails: true,
    });
    failing.intersect(true, true);
    await flush();
    expect(failing.onFallback).toHaveBeenCalledOnce();
    expect(failing.createProgram).not.toHaveBeenCalled();
    failing.controller.destroy();

    const missing = await createHarness({ programAvailable: false });
    missing.intersect(true, true);
    await flush();
    expect(missing.onFallback).toHaveBeenCalledOnce();
    expect(missing.onReady).not.toHaveBeenCalled();
  });

  it("falls back and disposes when the context is lost or a render throws", async () => {
    const { canvas, program, onFallback, intersect } = await createHarness();

    intersect(true, true);
    await flush();
    canvas.dispatchEvent(new Event("webglcontextlost", { cancelable: true }));
    expect(onFallback).toHaveBeenCalledOnce();
    expect(program.dispose).toHaveBeenCalledOnce();

    const throwing = await createHarness();
    throwing.program.render.mockImplementation(() => {
      throw new Error("render failed");
    });
    throwing.intersect(true, true);
    await flush();
    expect(throwing.onFallback).toHaveBeenCalledOnce();
    expect(throwing.onReady).not.toHaveBeenCalled();
  });
});

describe("dither image field motion", () => {
  it("drifts while visible in light mode and pauses when hidden or suspended", async () => {
    const { program, frames, runtime, controller, arrive, runFrames } = await createHarness();

    await arrive();
    expect(frames.size).toBe(1);

    runFrames(3);
    expect(program.render).toHaveBeenCalledTimes(2);
    expect(program.render.mock.lastCall?.[0].elapsedMs).toBe(32);

    runtime.hidden = true;
    document.dispatchEvent(new Event("visibilitychange"));
    expect(frames.size).toBe(0);

    runtime.hidden = false;
    document.dispatchEvent(new Event("visibilitychange"));
    expect(frames.size).toBe(1);

    controller.setSuspended(true);
    expect(frames.size).toBe(0);

    controller.setSuspended(false);
    expect(frames.size).toBe(1);
  });

  it("never schedules frames in static mode", async () => {
    const { program, frames, surface, arrive } = await createHarness({ motion: "static" });

    await arrive();
    expect(program.render).toHaveBeenCalledOnce();
    expect(frames.size).toBe(0);

    surface.dispatchEvent(pointerEvent("pointerenter", { clientX: 300, clientY: 250 }));
    surface.dispatchEvent(pointerEvent("pointermove", { clientX: 320, clientY: 260 }));
    expect(frames.size).toBe(0);
    expect(program.render).toHaveBeenCalledOnce();
  });

  it("holds a single frame under reduced motion", async () => {
    const { program, frames, arrive } = await createHarness({ reducedMotion: true });

    await arrive();
    expect(program.render).toHaveBeenCalledOnce();
    expect(frames.size).toBe(0);
  });
});

describe("dither image field key light", () => {
  it("pauses the dither drift while the lens is open and resumes once it closes", async () => {
    const { program, arrive, runFrames } = await createHarness();

    await arrive();
    hover(500, 450);
    runFrames(6);
    const hovered = program.render.mock.calls.map(([frame]) => frame.elapsedMs);
    expect(hovered.every((elapsedMs) => elapsedMs === 0)).toBe(true);

    hover(AWAY.x, AWAY.y);
    runFrames(200);
    expect(program.render.mock.lastCall?.[0].elapsedMs).toBeGreaterThan(0);
  });

  it("opens the lens on the cursor at once while the key light eases in behind it", async () => {
    const { arrive, runFrames, lastLight, lastFrame, lensVars } = await createHarness();

    await arrive();
    hover(500, 450);
    expect(lastFrame()?.open).toBe(1);
    expect(lensVars()).toMatchObject({ x: "400px", y: "400px" });

    const easing = lastLight();
    expect(easing?.x).toBeGreaterThanOrEqual(140);
    expect(easing?.x).toBeLessThan(400);

    runFrames(200);
    expect(lastLight()).toEqual({ x: 400, y: 400 });
  });

  it("lets the lens leave with the cursor while the light runs to the edge and back", async () => {
    const { arrive, runFrames, lastLight, lastFrame, lensVars } = await createHarness();

    await arrive();
    hover(300, 250);
    runFrames(200);
    expect(lastLight()).toEqual({ x: 200, y: 200 });

    hover(AWAY.x, AWAY.y);
    runFrames(1);
    expect(lensVars()).toMatchObject({ x: "800px", y: "850px" });

    const heading = lastLight();
    expect(heading?.x).toBeGreaterThan(200);
    expect(heading?.x).toBeLessThanOrEqual(400);

    hover(AWAY.x + 200, AWAY.y);
    runFrames(1);
    expect(lensVars().x).toBe("1000px");

    runFrames(400);
    expect(lastFrame()?.open).toBe(0);
    expect(lastLight()).toEqual({ x: 140, y: 100 });
  });

  it("ignores pointer events that a scroll synthesised under a still cursor", async () => {
    const { arrive, runFrames, lastLight, lastFrame } = await createHarness();

    await arrive();
    scrollUnder(500, 450);
    runFrames(60);
    expect(lastFrame()?.open).toBe(0);
    expect(lastLight()).toEqual({ x: 140, y: 100 });
  });

  it("ignores hover from touch pointers and coarse devices", async () => {
    const touch = await createHarness();
    await touch.arrive();
    hover(500, 450, "touch");
    touch.runFrames(50);
    expect(touch.lastLight()).toEqual({ x: 140, y: 100 });
    touch.controller.destroy();

    const coarse = await createHarness({ finePointer: false });
    await coarse.arrive();
    hover(500, 450);
    coarse.runFrames(50);
    expect(coarse.lastLight()).toEqual({ x: 140, y: 100 });
  });

  it("snaps the light to the pointer without frames under reduced motion", async () => {
    const { frames, arrive, lastLight } = await createHarness({ reducedMotion: true });

    await arrive();
    hover(300, 250);
    expect(frames.size).toBe(0);
    expect(lastLight()).toEqual({ x: 200, y: 200 });
  });
});

describe("dither image field scroll following", () => {
  it("keeps the lens under a still cursor while the frame scrolls", async () => {
    const { arrive, runFrames, runtime, lastLight, lensVars } = await createHarness();

    await arrive();
    hover(300, 250);
    runFrames(200);
    expect(lensVars()).toMatchObject({ x: "200px", y: "200px", open: "1" });

    runtime.top = 10;
    scroll();
    runFrames(2);
    expect(lensVars()).toMatchObject({ x: "200px", y: "240px", open: "1" });

    runFrames(200);
    expect(lastLight()).toEqual({ x: 200, y: 240 });
  });

  it("opens the lens when a scroll carries the frame under a resting cursor", async () => {
    const { arrive, runFrames, runtime, lastFrame, lensVars } = await createHarness();

    await arrive();
    hover(300, 900);
    runFrames(4);
    expect(lastFrame()?.open).toBe(0);

    runtime.top = 700;
    scroll();
    runFrames(1);
    expect(lastFrame()?.open).toBe(1);
    expect(lensVars()).toMatchObject({ x: "200px", y: "200px", open: "1" });
  });

  it("releases the lens when a scroll carries the frame away from the cursor", async () => {
    const { arrive, runFrames, runtime, lastFrame } = await createHarness();

    await arrive();
    hover(300, 250);
    runFrames(200);
    expect(lastFrame()?.open).toBe(1);

    runtime.top = -900;
    scroll();
    runFrames(400);
    expect(lastFrame()?.open).toBe(0);
  });

  it("shuts the lens while the light is still running after the cursor", async () => {
    const { arrive, runFrames, lastFrame, lastLight } = await createHarness();

    await arrive();
    hover(300, 250);
    runFrames(200);
    expect(lastFrame()?.open).toBe(1);

    hover(AWAY.x + 600, AWAY.y + 600);
    runFrames(30);
    expect(lastFrame()?.open).toBe(0);
    expect(lastLight()).not.toEqual({ x: 140, y: 100 });
  });

  it("coalesces a burst of scroll events into one follow frame", async () => {
    const { arrive, runFrames, runtime, frames } = await createHarness();

    await arrive();
    hover(300, 250);
    runFrames(200);

    const drifting = frames.size;
    runtime.top = 20;
    scroll();
    scroll();
    scroll();
    expect(frames.size).toBe(drifting + 1);
  });

  it("stays shut for a scroll before any pointer, a coarse pointer, and static motion", async () => {
    const untouched = await createHarness();
    await untouched.arrive();
    untouched.runtime.top = 10;
    scroll();
    untouched.runFrames(4);
    expect(untouched.lastFrame()?.open).toBe(0);
    untouched.controller.destroy();

    const coarse = await createHarness({ finePointer: false });
    await coarse.arrive();
    hover(300, 250);
    coarse.runtime.top = 10;
    scroll();
    coarse.runFrames(4);
    expect(coarse.lastFrame()?.open).toBe(0);
    coarse.controller.destroy();

    const still = await createHarness({ motion: "static" });
    await still.arrive();
    hover(300, 250);
    still.runtime.top = 10;
    scroll();
    expect(still.frames.size).toBe(0);
    expect(still.program.render).toHaveBeenCalledOnce();
  });
});

describe("dither image field lens", () => {
  it("stays shut until a fine pointer arrives", async () => {
    const { arrive, lastFrame, lensVars } = await createHarness();

    await arrive();
    expect(lastFrame()).toMatchObject({ lensCore: 0, open: 0 });
    expect(lensVars()).toMatchObject({ outer: "0px", core: "0px", open: "0" });
  });

  it("opens the lens on the pointer and closes it on leave", async () => {
    const { preset, arrive, runFrames, lastFrame, lensVars } = await createHarness();

    await arrive();
    hover(300, 250);
    runFrames(200);

    const open = lastFrame();
    expect(open?.open).toBe(1);
    expect(open?.lensCore).toBeCloseTo(preset.lensCore * 400, 5);
    expect(lensVars()).toMatchObject({
      x: "200px",
      y: "200px",
      outer: `${preset.lens * 400}px`,
      core: `${preset.lensCore * 400}px`,
      open: "1",
    });

    hover(AWAY.x, AWAY.y);
    runFrames(200);
    expect(lastFrame()).toMatchObject({ lensCore: 0, open: 0 });
    expect(lensVars().outer).toBe("0px");
  });

  it("ignores hover from touch pointers and coarse devices", async () => {
    const touch = await createHarness();
    await touch.arrive();
    hover(300, 250, "touch");
    touch.runFrames(50);
    expect(touch.lastFrame()?.open).toBe(0);
    touch.controller.destroy();

    const coarse = await createHarness({ finePointer: false });
    await coarse.arrive();
    hover(300, 250);
    coarse.runFrames(50);
    expect(coarse.lastFrame()?.open).toBe(0);
  });

  it("snaps the lens open without frames under reduced motion", async () => {
    const { preset, frames, arrive, lastFrame, lensVars } = await createHarness({
      reducedMotion: true,
    });

    await arrive();
    hover(300, 250);
    expect(frames.size).toBe(0);
    expect(lastFrame()).toMatchObject({ open: 1, lensCore: preset.lensCore * 400 });

    hover(AWAY.x, AWAY.y);
    expect(lastFrame()?.open).toBe(0);
    expect(lensVars().open).toBe("0");
  });

  it("clears the lens properties when the context is lost mid-hover", async () => {
    const { canvas, onFallback, arrive, runFrames, lensVars } = await createHarness();

    await arrive();
    hover(300, 250);
    runFrames(200);
    expect(lensVars().open).toBe("1");

    canvas.dispatchEvent(new Event("webglcontextlost", { cancelable: true }));
    expect(onFallback).toHaveBeenCalledOnce();
    expect(lensVars()).toEqual({ x: "", y: "", outer: "", core: "", open: "" });
  });
});

describe("dither image field touch", () => {
  it("opens the lens under a dragging finger and returns it on release", async () => {
    const harness = await createHarness({ finePointer: false });

    await harness.arrive();
    harness.touchDown(300, 250);
    expect(harness.capturePointer).toHaveBeenCalledExactlyOnceWith(TOUCH_POINTER_ID);
    expect(harness.lastFrame()?.open).toBe(1);
    expect(harness.lensVars()).toMatchObject({ x: "200px", y: "200px", open: "1" });

    harness.touchMove(340, 270);
    harness.runFrames(200);
    expect(harness.lastLight()).toEqual({ x: 240, y: 220 });
    expect(harness.lensVars()).toMatchObject({ x: "240px", y: "220px", open: "1" });

    harness.touchUp(340, 270);
    harness.runFrames(400);
    expect(harness.lastFrame()?.open).toBe(0);
    expect(harness.lastLight()).toEqual({ x: 140, y: 100 });
  });

  it("pulses the lens for a tap and returns after the linger", async () => {
    const harness = await createHarness({ finePointer: false });

    await harness.arrive();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    harness.touchDown(300, 250);
    expect(harness.lastFrame()?.open).toBe(1);

    harness.touchUp(300, 250);
    harness.runFrames(4);
    expect(harness.lastFrame()?.open).toBe(1);

    vi.advanceTimersByTime(TOUCH_LINGER_MS - 1);
    harness.runFrames(4);
    expect(harness.lastFrame()?.open).toBe(1);

    vi.advanceTimersByTime(1);
    harness.runFrames(400);
    expect(harness.lastFrame()?.open).toBe(0);
    expect(harness.lastLight()).toEqual({ x: 140, y: 100 });
  });

  it("keeps a tap's lens open through the touch lift's document pointerleave", async () => {
    const harness = await createHarness({ finePointer: false });

    await harness.arrive();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    harness.touchDown(300, 250);
    harness.touchUp(300, 250);
    document.dispatchEvent(new Event("pointerleave"));
    harness.runFrames(4);
    expect(harness.lastFrame()?.open).toBe(1);

    vi.advanceTimersByTime(TOUCH_LINGER_MS);
    harness.runFrames(400);
    expect(harness.lastFrame()?.open).toBe(0);
  });

  it("keeps the lens shut for a finger while suspended or offscreen", async () => {
    const suspended = await createHarness({ finePointer: false });
    await suspended.arrive();
    suspended.controller.setSuspended(true);
    suspended.touchDown(300, 250);
    suspended.touchMove(320, 260);
    suspended.runFrames(10);
    expect(suspended.capturePointer).not.toHaveBeenCalled();
    expect(suspended.lastFrame()?.open).toBe(0);
    suspended.controller.destroy();

    const offscreen = await createHarness({ finePointer: false });
    await offscreen.arrive();
    offscreen.intersect(false, false);
    offscreen.touchDown(300, 250);
    offscreen.runFrames(10);
    expect(offscreen.capturePointer).not.toHaveBeenCalled();
    expect(offscreen.lastFrame()?.open).toBe(0);
  });

  it("lets a browser cancel and the window pointercancel release only once", async () => {
    const harness = await createHarness({ finePointer: false });

    await harness.arrive();
    harness.touchDown(300, 250);
    harness.touchMove(320, 260);
    harness.runFrames(4);
    expect(harness.lastFrame()?.open).toBe(1);

    harness.touchCancel();
    window.dispatchEvent(
      pointerEvent("pointercancel", { clientX: 320, clientY: 260, pointerType: "touch" }),
    );
    harness.runFrames(400);
    expect(harness.lastFrame()?.open).toBe(0);
    expect(harness.lastLight()).toEqual({ x: 140, y: 100 });
    expect(harness.onEngage).toHaveBeenCalledExactlyOnceWith({
      gesture: "drag",
      pointer: "touch",
    });
  });

  it("reports hover, tap and drag engagements once each", async () => {
    const harness = await createHarness();

    await harness.arrive();
    hover(300, 250);
    harness.runFrames(4);
    hover(320, 260);
    expect(harness.onEngage).toHaveBeenCalledExactlyOnceWith({
      gesture: "hover",
      pointer: "mouse",
    });

    hover(AWAY.x, AWAY.y);
    harness.runFrames(400);
    harness.touchDown(300, 250);
    harness.touchMove(360, 290);
    harness.touchUp(360, 290);
    harness.runFrames(400);
    expect(harness.onEngage).toHaveBeenNthCalledWith(2, { gesture: "drag", pointer: "touch" });

    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    harness.touchDown(300, 250);
    harness.touchUp(300, 250);
    vi.advanceTimersByTime(TOUCH_LINGER_MS);
    expect(harness.onEngage).toHaveBeenNthCalledWith(3, { gesture: "tap", pointer: "touch" });
    expect(harness.onEngage).toHaveBeenCalledTimes(3);
  });
});

describe("dither image field teardown", () => {
  it("disconnects, disposes, and ignores late pointer input after destroy", async () => {
    const harness = await createHarness();
    const { controller, program, surface, frames, intersections } = harness;

    await harness.arrive();
    controller.destroy();
    expect(program.dispose).toHaveBeenCalledOnce();
    expect(frames.size).toBe(0);
    intersections.forEach((observer) => {
      expect(observer.disconnect).toHaveBeenCalledOnce();
    });

    surface.dispatchEvent(pointerEvent("pointerenter", { clientX: 300, clientY: 250 }));
    expect(frames.size).toBe(0);

    const drawn = program.render.mock.calls.length;
    harness.touchDown(300, 250);
    harness.touchMove(320, 260);
    harness.touchUp(320, 260);
    expect(harness.capturePointer).not.toHaveBeenCalled();
    expect(harness.onEngage).not.toHaveBeenCalled();
    expect(program.render).toHaveBeenCalledTimes(drawn);
    expect(frames.size).toBe(0);
  });

  it("disposes a program that finishes preparing after destroy", async () => {
    const { controller, program, onReady, intersect } = await createHarness({
      source: PORTRAIT_SOURCE,
    });

    intersect(true, true);
    controller.destroy();
    await flush();
    expect(program.dispose).toHaveBeenCalledOnce();
    expect(onReady).not.toHaveBeenCalled();
  });
});
