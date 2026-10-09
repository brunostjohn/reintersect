import type { Point, Viewport } from "#geometry/types.ts";
import type { MapFrame, MapHits, MapView } from "#render/frame.ts";
import type { PassportCapture } from "#types.ts";
import { tick } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makePassportFixture, PASSPORT_FIXTURES } from "#fixtures/passportFixtures.ts";
import { nextHitInDirection } from "#geometry/spatialNav.ts";
import { BANDS, NODE_TYPES } from "#model/constants.ts";
import { INTRO_END_MS, INTRO_TAIL_MS, REDUCED_INTRO_MS } from "#model/intro.ts";
import { toScene } from "#model/scene.ts";
import { MapController } from "./mapController.svelte";
import { mapFit } from "./view";

const capture = vi.fn<PassportCapture>();

const SCENE = toScene(makePassportFixture(PASSPORT_FIXTURES.small));

const WIDE: Viewport = { width: 1440, height: 900 };

const PHONE: Viewport = { width: 390, height: 844 };

const FRAME_MS = 16;

const DWELL_MS = 800;

const HIT_R = 4;

const NO_HITS: MapHits = { nodes: [], territories: [] };

const OVERVIEW: MapView = { x: 0, y: 0, z: 1 };

const cleanups: (() => void)[] = [];

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();

  capture.mockReset();
  vi.useRealTimers();
});

interface MountOptions {
  readonly reduced?: boolean;
  readonly viewport?: Viewport;
}

interface StageSlot {
  hits: MapHits;
  ms: number;
}

const toScreen = (frame: MapFrame, viewport: Viewport, world: Point) => ({
  x: viewport.width / 2 + (world.x - frame.view.x) * frame.fit * frame.view.z,
  y: viewport.height / 2 + (world.y - frame.view.y) * frame.fit * frame.view.z,
});

const toWorld = (frame: MapFrame, viewport: Viewport, screen: Point) => ({
  x: frame.view.x + (screen.x - viewport.width / 2) / (frame.fit * frame.view.z),
  y: frame.view.y + (screen.y - viewport.height / 2) / (frame.fit * frame.view.z),
});

const worldOf = (index: number) => ({ x: SCENE.world.x[index], y: SCENE.world.y[index] });

const nodeHits = (frame: MapFrame, viewport: Viewport) =>
  Array.from(SCENE.world.others, (index) => ({
    index,
    r: HIT_R,
    ...toScreen(frame, viewport, worldOf(index)),
  })).filter(({ x, y }) => x >= 0 && x <= viewport.width && y >= 0 && y <= viewport.height);

const mount = async ({ reduced = false, viewport = WIDE }: MountOptions = {}) => {
  const slot: StageSlot = { hits: NO_HITS, ms: 1000 };
  const onBack = vi.fn();
  const map = new MapController({
    scene: SCENE,
    reducedMotion: () => reduced,
    hits: () => slot.hits,
    requestFrame: () => undefined,
    onBack,
    capture,
  });
  const surface = document.createElement("div");

  surface.setPointerCapture = () => undefined;
  document.body.append(surface);

  const detach = map.surface(surface);

  await tick();
  map.resize(viewport);
  map.enter({ intro: false });
  cleanups.push(() => {
    if (typeof detach === "function") detach();

    surface.remove();
    map.destroy();
  });

  const step = (dtMs = FRAME_MS) => {
    slot.ms += dtMs;

    return map.step(slot.ms, dtMs, viewport);
  };

  const settle = () => {
    const settled = Array.from({ length: 1000 }).some(() => {
      step();

      return !map.isAnimating();
    });

    expect(settled).toBe(true);

    return step();
  };

  const paint = (frame: MapFrame) => {
    slot.hits = { nodes: nodeHits(frame, viewport), territories: [] };

    return slot.hits;
  };

  return { map, surface, slot, onBack, step, settle, paint, viewport };
};

const press = (target: HTMLElement, init: KeyboardEventInit) => {
  const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });

  target.dispatchEvent(event);

  return event;
};

interface PointerInit {
  readonly type: string;
  readonly x: number;
  readonly y: number;
  readonly id?: number;
  readonly pointerType?: string;
}

const pointer = (
  surface: HTMLElement,
  { type, x, y, id = 1, pointerType = "touch" }: PointerInit,
) =>
  surface.dispatchEvent(
    new PointerEvent(type, {
      pointerId: id,
      pointerType,
      clientX: x,
      clientY: y,
      button: 0,
      bubbles: true,
      cancelable: true,
    }),
  );

const tap = (surface: HTMLElement, { x, y }: Point) => {
  pointer(surface, { type: "pointerdown", x, y });
  pointer(surface, { type: "pointerup", x, y });
};

const wheel = (surface: HTMLElement, init: WheelEventInit) =>
  surface.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, ...init }));

interface GestureInit {
  readonly scale: number;
  readonly clientX: number;
  readonly clientY: number;
}

const gesture = (surface: HTMLElement, type: string, init: GestureInit) =>
  surface.dispatchEvent(Object.assign(new Event(type, { bubbles: true, cancelable: true }), init));

const linksOf = (index: number) => {
  const { offsets, neighbours } = SCENE.adjacency;
  const links = new Set(neighbours.subarray(offsets[index], offsets[index + 1]));

  links.delete(index);
  links.delete(SCENE.selfIndex);

  return Array.from(links);
};

interface FramingCase {
  readonly index: number;
  readonly viewport: Viewport;
  readonly zoom: number;
}

const spanOf = (index: number) => {
  const nodes = [index, ...linksOf(index)];
  const xs = nodes.map((node) => SCENE.world.x[node]);
  const ys = nodes.map((node) => SCENE.world.y[node]);

  return {
    cx: (Math.min(...xs) + Math.max(...xs)) / 2,
    cy: (Math.min(...ys) + Math.max(...ys)) / 2,
    bw: Math.max(0.08, Math.max(...xs) - Math.min(...xs)),
    bh: Math.max(0.08, Math.max(...ys) - Math.min(...ys)),
  };
};

const rawZoom = (index: number, viewport: Viewport) => {
  const fit = mapFit(viewport);
  const { bw, bh } = spanOf(index);
  const usableH = viewport.height * (viewport.width < 720 ? 0.42 : 0.62);

  return Math.min((0.62 * viewport.width) / (bw * fit), usableH / (bh * fit));
};

const framing = ({ index, viewport, zoom }: FramingCase) => {
  const fit = mapFit(viewport);
  const { cx, cy } = spanOf(index);
  const z =
    linksOf(index).length > 0
      ? Math.min(5.5, Math.max(1.4, rawZoom(index, viewport)))
      : Math.max(zoom, 2.8);
  const lift = viewport.width < 720 ? (viewport.height * 0.25) / (fit * z) : 0;
  const reach = 1.15 * (1 - 1 / z);
  const clampCentre = (value: number) => Math.min(reach, Math.max(-reach, value));

  return {
    x: clampCentre(cx + (SCENE.world.x[index] - cx) * 0.35),
    y: clampCentre(cy + (SCENE.world.y[index] - cy) * 0.35 + lift),
    z,
  };
};

const expectView = (actual: MapView, expected: MapView, digits = 6) => {
  expect(actual.x).toBeCloseTo(expected.x, digits);
  expect(actual.y).toBeCloseTo(expected.y, digits);
  expect(actual.z).toBeCloseTo(expected.z, digits);
};

const LINKED = Array.from(SCENE.world.priority).filter((index) => linksOf(index).length > 1);

describe("MapController keyboard", () => {
  it("clears the focus on Escape before going back to the cover", async () => {
    const { map, surface, onBack, step, paint } = await mount();
    const outside = vi.fn();

    document.body.addEventListener("keydown", outside);
    cleanups.push(() => document.body.removeEventListener("keydown", outside));
    paint(step());
    press(surface, { key: "ArrowRight" });

    expect(map.focus.index).not.toBeNull();

    const clearing = press(surface, { key: "Escape" });

    expect(clearing.defaultPrevented).toBe(true);
    expect(map.focus.index).toBeNull();
    expect(onBack).not.toHaveBeenCalled();

    press(surface, { key: "Escape" });

    expect(onBack).toHaveBeenCalledOnce();
    expect(outside).toHaveBeenCalledOnce();
  });

  it("zooms 1.5x about the centre with plus and minus and shows everything with 0 and Home", async () => {
    const { map, surface, settle } = await mount();

    press(surface, { key: "+" });
    expectView(settle().view, { x: 0, y: 0, z: 1.5 });
    expect(map.canZoomOut).toBe(true);
    expect(map.canFit).toBe(true);

    press(surface, { key: "=" });
    expect(settle().view.z).toBeCloseTo(2.25, 6);

    press(surface, { key: "-" });
    expect(settle().view.z).toBeCloseTo(1.5, 6);

    press(surface, { key: "ArrowRight", shiftKey: true });
    press(surface, { key: "0" });
    expectView(settle().view, OVERVIEW);
    expect(map.canZoomOut).toBe(false);
    expect(map.canFit).toBe(false);
    expect(map.canZoomIn).toBe(true);

    map.zoomIn();
    settle();
    press(surface, { key: "Home" });
    expectView(settle().view, OVERVIEW);
  });

  it("pans 80px with Shift and the arrows, four times further with Alt", async () => {
    const { surface, settle } = await mount();

    for (const _press of [1, 2, 3]) press(surface, { key: "+" });

    const zoomed = settle();
    const unit = 1 / (zoomed.fit * zoomed.view.z);

    press(surface, { key: "ArrowRight", shiftKey: true });
    expect(settle().view.x).toBeCloseTo(zoomed.view.x + 80 * unit, 6);

    press(surface, { key: "ArrowLeft", shiftKey: true, altKey: true });
    press(surface, { key: "ArrowDown", shiftKey: true });

    const panned = settle().view;

    expect(panned.x).toBeCloseTo(zoomed.view.x - 240 * unit, 6);
    expect(panned.y).toBeCloseTo(zoomed.view.y + 80 * unit, 6);
  });

  it("moves the focus spatially over the painted hits and re-centres it with Enter", async () => {
    const { map, surface, step, settle, paint, viewport } = await mount();
    const hits = paint(step());
    const expected = nextHitInDirection({
      hits: hits.nodes,
      salience: SCENE.salience,
      from: null,
      direction: "right",
      viewport,
    });

    expect(expected).not.toBeNull();

    press(surface, { key: "ArrowRight" });

    const index = map.focus.index ?? -1;

    expect(index).toBe(expected);
    expect(map.announcement).toContain(SCENE.names[index]);

    const framed = settle().view;

    expectView(framed, framing({ index, viewport, zoom: 1 }));

    press(surface, { key: "ArrowUp", shiftKey: true, altKey: true });
    expect(settle().view.y).not.toBeCloseTo(framed.y, 3);

    press(surface, { key: "Enter" });
    expectView(settle().view, framed);
  });

  it("pans 40% of the view when no hit lies that way", async () => {
    const { map, surface, settle } = await mount();

    for (const _press of [1, 2, 3]) press(surface, { key: "+" });

    const zoomed = settle();

    press(surface, { key: "ArrowLeft" });

    expect(map.focus.index).toBeNull();
    expect(settle().view.x).toBeCloseTo(
      zoomed.view.x - (0.4 * WIDE.width) / (zoomed.fit * zoomed.view.z),
      6,
    );
  });

  it("ignores keys typed into an editable field", async () => {
    const { map, surface, settle } = await mount();
    const field = document.createElement("input");

    surface.append(field);

    const typed = press(field, { key: "+" });

    expect(typed.defaultPrevented).toBe(false);
    expect(map.isAnimating()).toBe(false);
    expectView(settle().view, OVERVIEW);
  });
});

describe("MapController focus analytics", () => {
  it("captures a focus only after it dwells for 800ms, counting each one", async () => {
    vi.useFakeTimers();

    const { surface, step, paint } = await mount();
    const hits = paint(step());

    press(surface, { key: "ArrowRight" });
    vi.advanceTimersByTime(DWELL_MS - 1);
    press(surface, { key: "Escape" });
    vi.advanceTimersByTime(DWELL_MS * 2);

    expect(capture).not.toHaveBeenCalled();

    const [target] = hits.nodes;

    tap(surface, target);
    vi.advanceTimersByTime(DWELL_MS - 1);

    expect(capture).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);

    expect(capture).toHaveBeenCalledOnce();
    expect(capture).toHaveBeenLastCalledWith("passport_map_focused", {
      node_type: NODE_TYPES[SCENE.type[target.index]],
      band: BANDS[SCENE.band[target.index]],
      via: "pointer",
      focus_ordinal: 1,
    });
  });
});

describe("MapController pointer", () => {
  it("focuses the nearest node a tap hits, frames its links, and clears on empty field", async () => {
    const { map, surface, slot, step, settle, paint, viewport } = await mount();
    const [index] = LINKED;
    const hits = paint(step());
    const target = hits.nodes.find((hit) => hit.index === index);

    expect(target).toBeDefined();

    tap(surface, { x: target?.x ?? 0, y: target?.y ?? 0 });

    expect(map.focus.index).toBe(index);
    expect(map.isAnimating()).toBe(true);
    expectView(settle().view, framing({ index, viewport, zoom: 1 }));

    slot.hits = NO_HITS;
    tap(surface, { x: 5, y: 5 });

    expect(map.focus.index).toBeNull();
  });

  it("flies to a territory when its ring label is tapped, ahead of any node under it", async () => {
    const { map, surface, slot, settle } = await mount();
    const [, territory] = SCENE.world.territories;

    slot.hits = {
      nodes: [{ index: SCENE.world.others[0], x: 150, y: 116, r: HIT_R }],
      territories: [{ territory: territory.id, x0: 100, y0: 100, x1: 200, y1: 132 }],
    };
    tap(surface, { x: 150, y: 116 });

    expect(map.focus.index).toBeNull();
    expectView(settle().view, {
      x: 0.45 * Math.cos(territory.mid),
      y: 0.45 * Math.sin(territory.mid),
      z: 3.4,
    });
  });

  it("pans 1:1 with a pointer drag past the 4px slop, with grab cursors", async () => {
    const { map, surface, step, settle } = await mount();

    for (const _press of [1, 2]) press(surface, { key: "+" });

    const zoomed = settle();

    expect(surface.style.cursor).toBe("grab");

    pointer(surface, { type: "pointerdown", x: 700, y: 450, pointerType: "mouse" });
    pointer(surface, { type: "pointermove", x: 702, y: 450, pointerType: "mouse" });

    expect(surface.style.cursor).toBe("grab");

    pointer(surface, { type: "pointermove", x: 740, y: 420, pointerType: "mouse" });

    expect(surface.style.cursor).toBe("grabbing");

    const dragged = step(0);

    expect(dragged.view.x).toBeCloseTo(zoomed.view.x - 38 / (zoomed.fit * zoomed.view.z), 9);
    expect(dragged.view.y).toBeCloseTo(zoomed.view.y + 30 / (zoomed.fit * zoomed.view.z), 9);
    expect(map.isAnimating()).toBe(false);

    pointer(surface, { type: "pointerup", x: 740, y: 420, pointerType: "mouse" });

    expect(surface.style.cursor).toBe("grab");
    expect(map.focus.index).toBeNull();
  });

  it("shows a pointer cursor over a hit", async () => {
    const { surface, step, paint } = await mount();
    const [target] = paint(step()).nodes;

    pointer(surface, { type: "pointermove", x: target.x, y: target.y, pointerType: "mouse" });

    await vi.waitFor(() => expect(surface.style.cursor).toBe("pointer"));
  });

  it("pinches with two fingers about the moving midpoint, 1:1", async () => {
    const { map, surface, step, viewport } = await mount();
    const before = step();
    const anchor = toWorld(before, viewport, { x: 820, y: 450 });

    pointer(surface, { type: "pointerdown", x: 620, y: 450, id: 1 });
    pointer(surface, { type: "pointerdown", x: 820, y: 450, id: 2 });
    pointer(surface, { type: "pointermove", x: 1020, y: 450, id: 2 });

    const pinched = step();

    expect(pinched.view.z).toBeCloseTo(2, 9);
    expect(toScreen(pinched, viewport, anchor).x).toBeCloseTo(920, 6);
    expect(toScreen(pinched, viewport, anchor).y).toBeCloseTo(450, 6);
    expect(map.isAnimating()).toBe(false);

    pointer(surface, { type: "pointerup", x: 1020, y: 450, id: 2 });
    pointer(surface, { type: "pointerup", x: 620, y: 450, id: 1 });

    expect(map.focus.index).toBeNull();
  });

  it("routes a ctrl-wheel pinch through zoomNow: the goal moves first, then the view follows", async () => {
    const { surface, step, settle, viewport } = await mount();
    const cursor = { x: 900, y: 300 };
    const anchor = toWorld(step(), viewport, cursor);

    wheel(surface, { clientX: cursor.x, clientY: cursor.y, deltaY: -50, ctrlKey: true });

    expectView(step(0).view, OVERVIEW);

    const first = step();

    expect(Math.log(first.view.z) / 0.5).toBeCloseTo(1 - Math.exp(-FRAME_MS / 40), 6);
    expect(toScreen(first, viewport, anchor).x).toBeCloseTo(cursor.x, 6);

    const landed = settle();

    expect(landed.view.z).toBeCloseTo(Math.exp(0.5), 6);
    expect(toScreen(landed, viewport, anchor).x).toBeCloseTo(cursor.x, 3);
    expect(toScreen(landed, viewport, anchor).y).toBeCloseTo(cursor.y, 3);
  });

  it("pans with two fingers on a trackpad through the goal", async () => {
    const { surface, step, settle } = await mount();

    for (const _press of [1, 2]) press(surface, { key: "+" });

    const zoomed = settle();
    const unit = 1 / (zoomed.fit * zoomed.view.z);

    wheel(surface, { deltaX: 30.5, deltaY: -12.25 });

    expectView(step(0).view, zoomed.view, 9);
    expect(step().view.x - zoomed.view.x).toBeCloseTo(
      30.5 * unit * (1 - Math.exp(-FRAME_MS / 40)),
      9,
    );

    const panned = settle().view;

    expect(panned.x).toBeCloseTo(zoomed.view.x + 30.5 * unit, 6);
    expect(panned.y).toBeCloseTo(zoomed.view.y - 12.25 * unit, 6);
    expect(panned.z).toBeCloseTo(zoomed.view.z, 9);
  });

  it("smooths a mouse wheel zoom with the point under the cursor pinned", async () => {
    const { surface, step, settle, viewport } = await mount();
    const cursor = { x: 900, y: 300 };
    const anchor = toWorld(step(), viewport, cursor);

    wheel(surface, { clientX: cursor.x, clientY: cursor.y, deltaY: -300 });

    const first = step();

    expect(Math.log(first.view.z) / 0.54).toBeCloseTo(1 - Math.exp(-FRAME_MS / 85), 6);

    const frames = Array.from({ length: 40 }, () => step());
    const drift = Math.max(
      ...frames.map((frame) => {
        const at = toScreen(frame, viewport, anchor);

        return Math.hypot(at.x - cursor.x, at.y - cursor.y);
      }),
    );

    expect(drift).toBeLessThanOrEqual(0.5);
    expect(settle().view.z).toBeCloseTo(Math.exp(0.54), 6);
  });

  it("zooms 2.2x at a double-click", async () => {
    const { surface, step, settle, viewport } = await mount();
    const cursor = { x: 900, y: 300 };
    const anchor = toWorld(step(), viewport, cursor);

    surface.dispatchEvent(
      new MouseEvent("dblclick", { clientX: cursor.x, clientY: cursor.y, bubbles: true }),
    );

    const landed = settle();

    expect(landed.view.z).toBeCloseTo(2.2, 6);
    expect(toScreen(landed, viewport, anchor).x).toBeCloseTo(cursor.x, 3);
    expect(toScreen(landed, viewport, anchor).y).toBeCloseTo(cursor.y, 3);
  });

  it("zooms with a Safari gesture and ignores ctrl-wheel while it lasts", async () => {
    const { surface, settle } = await mount();
    const at = { clientX: 720, clientY: 450 };

    gesture(surface, "gesturestart", { scale: 1, ...at });
    gesture(surface, "gesturechange", { scale: 1.2, ...at });
    wheel(surface, { clientX: 720, clientY: 450, deltaY: -50, ctrlKey: true });
    gesture(surface, "gesturechange", { scale: 1.5, ...at });
    gesture(surface, "gestureend", { scale: 1.5, ...at });

    expect(settle().view.z).toBeCloseTo(1.5, 6);

    wheel(surface, { clientX: 720, clientY: 450, deltaY: -50, ctrlKey: true });

    expect(settle().view.z).toBeCloseTo(1.5 * Math.exp(0.5), 6);
  });
});

describe("MapController focus camera", () => {
  it("frames the focus and its links, clamping the zoom to [1.4, 5.5]", async () => {
    const tight = LINKED.find((index) => rawZoom(index, WIDE) > 5.5) ?? -1;
    const spread = LINKED.find((index) => rawZoom(index, WIDE) < 1.4) ?? -1;
    const { map, settle } = await mount();

    expect(tight).toBeGreaterThanOrEqual(0);
    expect(spread).toBeGreaterThanOrEqual(0);

    map.focusNode(tight, "card");

    const close = settle().view;

    expectView(close, framing({ index: tight, viewport: WIDE, zoom: 1 }));
    expect(close.z).toBeCloseTo(5.5, 9);

    map.focusNode(spread, "card");

    const far = settle().view;

    expectView(far, framing({ index: spread, viewport: WIDE, zoom: close.z }));
    expect(far.z).toBeCloseTo(1.4, 9);
  });

  it("lifts the focus above the docked card on narrow screens", async () => {
    const [index] = LINKED;
    const { map, settle, viewport } = await mount({ viewport: PHONE });

    map.focusNode(index, "card");

    const landed = settle();
    const expected = framing({ index, viewport, zoom: 1 });
    const node = toScreen(landed, viewport, worldOf(index));

    expectView(landed.view, expected);
    expect(node.y).toBeLessThan(viewport.height / 2);
  });

  it("flies to at least 2.8x for a node without links, in 700ms", async () => {
    const lone = Array.from(SCENE.world.others).find((index) => linksOf(index).length === 0) ?? -1;
    const { map, step } = await mount();

    expect(lone).toBeGreaterThanOrEqual(0);

    map.focusNode(lone, "card");

    const flight = Array.from({ length: 44 }, () => step().view);

    expect(flight[42].z).toBeLessThan(2.8 - 1e-9);
    expectView(flight[43], framing({ index: lone, viewport: WIDE, zoom: 1 }));
    expect(flight[43].z).toBeCloseTo(2.8, 9);
  });

  it("lands flights in one frame under reduced motion", async () => {
    const [index] = LINKED;
    const { map, step, viewport } = await mount({ reduced: true });

    map.focusNode(index, "card");
    expectView(step().view, framing({ index, viewport, zoom: 1 }));

    map.showAll();
    expectView(step().view, OVERVIEW);
  });
});

describe("MapController frames", () => {
  it("lands an entry without the intro settled at the overview", async () => {
    const { map, step } = await mount();

    map.zoomIn();
    step();
    map.enter({ intro: false });

    const entered = step();

    expectView(entered.view, OVERVIEW);
    expect(entered.introMs).toBe(REDUCED_INTRO_MS);
    expect(entered.moved).toBe(true);
    expect(entered.zoomVelocity).toBe(0);
    expect(map.isAnimating()).toBe(false);
    expect(step().moved).toBe(false);
  });

  it("plays the intro from zero and keeps animating through its tail", async () => {
    const { map, step } = await mount();

    map.enter({ intro: true });

    expect(step(FRAME_MS).introMs).toBe(FRAME_MS);
    expect(map.isAnimating()).toBe(true);

    step(INTRO_END_MS + INTRO_TAIL_MS - FRAME_MS - 1);

    expect(map.isAnimating()).toBe(true);

    step(1);

    expect(map.isAnimating()).toBe(false);
  });

  it("keeps the intro settled under reduced motion", async () => {
    const { map, step } = await mount({ reduced: true });

    map.enter({ intro: true });

    expect(step().introMs).toBe(REDUCED_INTRO_MS);
    expect(map.isAnimating()).toBe(false);
  });

  it("reports motion, zoom velocity and the focus frame", async () => {
    const { map, surface, step, settle } = await mount();
    const [index] = LINKED;

    press(surface, { key: "+" });

    const zooming = step();

    expect(zooming.moved).toBe(true);
    expect(zooming.zoomVelocity).toBeGreaterThan(0);
    expect(settle().moved).toBe(false);

    map.focusNode(index, "card");

    const focused = step();

    expect(focused.focus.shown).toBe(index);
    expect(focused.focus.amount).toBeGreaterThan(0);
    expect(focused.focus.keep?.[index]).toBe(1);

    map.clearFocus();

    expect(settle().focus.shown).toBeNull();
  });
});
