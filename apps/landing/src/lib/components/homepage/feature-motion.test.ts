import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from "vitest";
import { clamp, createFeatureMotion, originOf, travelOffset } from "./feature-motion";

interface AnimationRecord {
  element: HTMLElement;
  frames: Keyframe[];
  options: KeyframeAnimationOptions;
  cancel: Mock;
  finish: Mock;
}

interface SceneOptions {
  keyboard?: boolean;
  reducedMotion?: boolean;
  isDrawer?: () => boolean;
}

const ENTER_EASING = "cubic-bezier(0.23, 1, 0.32, 1)";
const DRAWER_EASING = "cubic-bezier(0.32, 0.72, 0, 1)";
const PANEL_RECT = new DOMRect(350, 200, 760, 600);
const CARD_RECT = new DOMRect(100, 300, 180, 240);

const animations: AnimationRecord[] = [];

const originalAnimate = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "animate");

beforeEach(() => {
  animations.length = 0;
  Object.defineProperty(HTMLElement.prototype, "animate", {
    configurable: true,
    value: vi.fn(function animateElement(
      this: HTMLElement,
      frames: Keyframe[],
      options: KeyframeAnimationOptions,
    ) {
      const resolver = { finish: () => {}, cancel: () => {} };
      const finished = new Promise<void>((resolve, reject) => {
        resolver.finish = resolve;
        resolver.cancel = () => reject(new DOMException("Cancelled", "AbortError"));
      });
      const record: AnimationRecord = {
        element: this,
        frames,
        options,
        finish: vi.fn(() => resolver.finish()),
        cancel: vi.fn(() => resolver.cancel()),
      };
      animations.push(record);

      return { finished, finish: record.finish, cancel: record.cancel, commitStyles: () => {} };
    }),
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  if (originalAnimate) Object.defineProperty(HTMLElement.prototype, "animate", originalAnimate);
  else Reflect.deleteProperty(HTMLElement.prototype, "animate");
});

const createScene = (motion: SceneOptions = {}) => {
  const panel = document.createElement("div");
  const source = document.createElement("button");
  const overlay = document.createElement("div");
  vi.spyOn(panel, "getBoundingClientRect").mockReturnValue(PANEL_RECT);
  vi.spyOn(source, "getBoundingClientRect").mockReturnValue(CARD_RECT);
  const controller = createFeatureMotion({
    panel,
    source,
    overlay,
    keyboard: motion.keyboard ?? false,
    reducedMotion: motion.reducedMotion ?? false,
    isDrawer: motion.isDrawer ?? (() => false),
  });

  return { controller, panel, source, overlay };
};

const recordsFor = (element: HTMLElement) =>
  animations.filter((record) => record.element === element);

const lastRecord = (element: HTMLElement) => recordsFor(element).at(-1);

const finishAll = () => {
  for (const record of animations) record.finish();
};

const cancelAll = () => {
  for (const record of animations) record.cancel();
};

describe("feature motion geometry", () => {
  it.each([
    {
      name: "clamps a distant card to the travel budget",
      panel: PANEL_RECT,
      card: CARD_RECT,
      magnitude: 24,
      origin: "0px 220px",
    },
    {
      name: "leaves a centred card still",
      panel: new DOMRect(0, 0, 400, 300),
      card: new DOMRect(150, 100, 100, 100),
      magnitude: 0,
      origin: "200px 150px",
    },
    {
      name: "leaves a near card unclamped",
      panel: new DOMRect(0, 0, 400, 300),
      card: new DOMRect(156, 108, 100, 100),
      magnitude: 10,
      origin: "206px 158px",
    },
    {
      name: "stays finite for a zero-size panel",
      panel: new DOMRect(0, 0, 0, 0),
      card: CARD_RECT,
      magnitude: 24,
      origin: "0px 0px",
    },
  ])("$name", ({ panel, card, magnitude, origin }) => {
    const offset = travelOffset(panel, card);
    const rawX = card.left + card.width / 2 - (panel.left + panel.width / 2);
    const rawY = card.top + card.height / 2 - (panel.top + panel.height / 2);

    expect(Number.isFinite(offset.x)).toBe(true);
    expect(Number.isFinite(offset.y)).toBe(true);
    expect(Math.hypot(offset.x, offset.y)).toBeCloseTo(magnitude, 6);
    expect(offset.x * rawY).toBeCloseTo(offset.y * rawX, 6);
    expect(Math.sign(offset.x)).toBe(Math.sign(rawX));
    expect(Math.sign(offset.y)).toBe(Math.sign(rawY));
    expect(originOf(panel, card)).toBe(origin);
  });

  it("clamps into the closed range", () => {
    expect(clamp(-40, 600)).toBe(0);
    expect(clamp(220, 600)).toBe(220);
    expect(clamp(900, 600)).toBe(600);
    expect(clamp(220, 0)).toBe(0);
  });
});

describe("feature motion", () => {
  it("expands the panel from the card it was opened by", async () => {
    const scene = createScene();
    const opened = scene.controller.open();
    const [enter] = recordsFor(scene.panel);

    expect(animations.map((record) => record.element)).toEqual([scene.panel, scene.overlay]);
    expect(enter.frames[0].opacity).toBe(0);
    expect(String(enter.frames[0].transform)).toMatch(
      /^translate\(-?[\d.]+px, -?[\d.]+px\) scale\(0\.96\)$/,
    );
    expect(enter.frames[1]).toEqual({ opacity: 1, transform: "none" });
    expect(enter.options).toEqual({ duration: 200, easing: ENTER_EASING, fill: "backwards" });
    expect(scene.panel.style.transformOrigin).toBe("0px 220px");

    finishAll();
    expect(await opened).toBe(true);
    scene.controller.destroy();
    expect(scene.panel.style.transformOrigin).toBe("");
  });

  it("never writes inline styles to the card or the document body", async () => {
    const scene = createScene();
    const opened = scene.controller.open();

    finishAll();
    await opened;
    expect(scene.source.getAttribute("style")).toBeNull();
    expect(document.body.getAttribute("style")).toBeNull();

    const closed = scene.controller.close();

    finishAll();
    await closed;
    expect(scene.source.getAttribute("style")).toBeNull();
    expect(document.body.getAttribute("style")).toBeNull();

    scene.controller.destroy();
    expect(scene.source.getAttribute("style")).toBeNull();
    expect(document.body.getAttribute("style")).toBeNull();
  });

  it("reverses an unfinished expansion from the sampled panel style", async () => {
    const scene = createScene();
    const opened = scene.controller.open();
    const [enter] = recordsFor(scene.panel);
    scene.panel.style.opacity = "0.4";
    scene.panel.style.transform = "translate(-6px, 4px) scale(0.98)";
    const closed = scene.controller.close();
    const exit = lastRecord(scene.panel);

    expect(enter.cancel).toHaveBeenCalledOnce();
    expect(exit?.frames[0]).toEqual({
      opacity: "0.4",
      transform: "translate(-6px, 4px) scale(0.98)",
    });
    expect(exit?.frames[1].opacity).toBe(0);
    expect(String(exit?.frames[1].transform)).toMatch(
      /^translate\(-?[\d.]+px, -?[\d.]+px\) scale\(0\.97\)$/,
    );
    expect(recordsFor(scene.panel)).toHaveLength(2);
    expect(recordsFor(scene.overlay)).toHaveLength(2);
    expect(await opened).toBe(false);

    finishAll();
    await expect(closed).resolves.toBeUndefined();
  });

  it("resolves both promises when close runs twice", async () => {
    const scene = createScene();
    const opened = scene.controller.open();

    finishAll();
    await opened;

    const first = scene.controller.close();
    const second = scene.controller.close();

    finishAll();
    await expect(first).resolves.toBeUndefined();
    await expect(second).resolves.toBeUndefined();
  });

  it("resolves close even when every exit animation is cancelled", async () => {
    const scene = createScene();
    const opened = scene.controller.open();

    finishAll();
    await opened;

    const closed = scene.controller.close();

    cancelAll();
    await expect(closed).resolves.toBeUndefined();
  });

  it("resolves close from the settle deadline when nothing reports finished", async () => {
    vi.useFakeTimers();
    const scene = createScene();
    const opened = scene.controller.open();

    finishAll();
    await opened;

    const closed = scene.controller.close();
    const exit = lastRecord(scene.panel);

    await vi.advanceTimersByTimeAsync(150 + 250 + 1);
    await expect(closed).resolves.toBeUndefined();
    expect(exit?.finish).toHaveBeenCalledOnce();
  });

  it("cancels every animation when destroy interrupts a close", async () => {
    const scene = createScene();
    const opened = scene.controller.open();

    finishAll();
    await opened;

    const closed = scene.controller.close();

    scene.controller.destroy();
    for (const record of animations) expect(record.cancel).toHaveBeenCalled();
    await expect(closed).resolves.toBeUndefined();
    expect(scene.source.getAttribute("style")).toBeNull();
    expect(document.body.getAttribute("style")).toBeNull();
    expect(scene.panel.style.transformOrigin).toBe("");
  });

  it("slides the drawer without scaling or fading the panel", async () => {
    const scene = createScene({ isDrawer: () => true });
    const opened = scene.controller.open();
    const [enter] = recordsFor(scene.panel);

    expect(enter.frames).toEqual([{ transform: "translateY(100%)" }, { transform: "none" }]);
    expect(enter.options).toEqual({ duration: 280, easing: DRAWER_EASING, fill: "backwards" });
    expect(scene.panel.style.transformOrigin).toBe("");
    expect(recordsFor(scene.overlay)[0].options.easing).toBe(ENTER_EASING);

    finishAll();
    await opened;

    const closed = scene.controller.close();
    const exit = lastRecord(scene.panel);

    expect(exit?.frames).toEqual([{ transform: "none" }, { transform: "translateY(100%)" }]);
    expect(exit?.options).toEqual({ duration: 240, easing: DRAWER_EASING, fill: "forwards" });
    expect(JSON.stringify(exit?.frames)).not.toContain("scale");

    finishAll();
    await closed;
    expect(scene.panel.style.transformOrigin).toBe("");
  });

  it.each([
    { name: "keyboard", motion: { keyboard: true }, enter: 120, exit: 120 },
    { name: "reduced motion", motion: { reducedMotion: true }, enter: 160, exit: 140 },
  ])("fades without transform for $name", async ({ motion, enter, exit }) => {
    const scene = createScene(motion);
    const opened = scene.controller.open();

    finishAll();
    expect(await opened).toBe(true);

    const closed = scene.controller.close();

    finishAll();
    await closed;
    expect(
      animations.flatMap((record) => record.frames).every((frame) => frame.transform === undefined),
    ).toBe(true);
    expect(recordsFor(scene.panel).map((record) => record.options.duration)).toEqual([enter, exit]);
    expect(recordsFor(scene.overlay)).toHaveLength(2);
    expect(scene.panel.style.transformOrigin).toBe("");
  });

  it("closes with drawer frames after the breakpoint flips", async () => {
    const viewport = { drawer: false };
    const scene = createScene({ isDrawer: () => viewport.drawer });
    const opened = scene.controller.open();

    finishAll();
    await opened;
    viewport.drawer = true;

    const closed = scene.controller.close();
    const exit = lastRecord(scene.panel);

    expect(exit?.frames.at(-1)).toEqual({ transform: "translateY(100%)" });
    expect(exit?.options.duration).toBe(240);

    finishAll();
    await closed;
    expect(scene.panel.style.transform).toBe("");
  });

  it("never listens for resize", async () => {
    const listen = vi.spyOn(window, "addEventListener");
    const scene = createScene();
    const opened = scene.controller.open();
    const closed = scene.controller.close();

    scene.controller.destroy();
    await opened;
    await closed;
    expect(listen.mock.calls.some(([type]) => type === "resize")).toBe(false);
  });
});
