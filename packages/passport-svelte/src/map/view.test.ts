import type { Point } from "#geometry/types.ts";
import type { MapView } from "#render/frame.ts";
import { describe, expect, it } from "vitest";
import { easeInOutCubic } from "#render/map/curves.ts";
import { MapViewState, mapFit } from "./view";

const VIEWPORT = { width: 1200, height: 800 };

const FIT = 288;

const FRAME_MS = 1000 / 60;

const FAST_FRAME_MS = 1000 / 120;

const CURSOR = { x: 800, y: 300 };

const WHEEL_FACTOR = Math.exp(0.54);

const makeState = (reducedMotion = false) => {
  const state = new MapViewState({ reducedMotion: () => reducedMotion });

  state.resize(VIEWPORT);

  return state;
};

const screenOf = (view: MapView, world: Point) => ({
  x: VIEWPORT.width / 2 + (world.x - view.x) * FIT * view.z,
  y: VIEWPORT.height / 2 + (world.y - view.y) * FIT * view.z,
});

const worldOf = (view: MapView, screen: Point) => ({
  x: view.x + (screen.x - VIEWPORT.width / 2) / (FIT * view.z),
  y: view.y + (screen.y - VIEWPORT.height / 2) / (FIT * view.z),
});

const trace = (state: MapViewState, frames: number) =>
  Array.from({ length: frames }, (_, frame) => {
    state.step(FRAME_MS, (frame + 1) * FRAME_MS);

    return state.view();
  });

const settle = (state: MapViewState) =>
  Array.from({ length: 600 }).findIndex((_, frame) => !state.step(FRAME_MS, frame * FRAME_MS));

const zoomedTo = (z: number) => {
  const state = makeState();

  state.zoomAt({ px: VIEWPORT.width / 2, py: VIEWPORT.height / 2, factor: z });
  settle(state);

  return state;
};

const drift = (views: readonly MapView[], world: Point) =>
  Math.max(
    ...views.map((view) => {
      const at = screenOf(view, world);

      return Math.hypot(at.x - CURSOR.x, at.y - CURSOR.y);
    }),
  );

const variation = (values: readonly number[]) => {
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const spread = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length;

  return Math.sqrt(spread) / mean;
};

const expectView = (view: MapView, expected: MapView) => {
  expect(view.x).toBeCloseTo(expected.x, 10);
  expect(view.y).toBeCloseTo(expected.y, 10);
  expect(view.z).toBeCloseTo(expected.z, 10);
};

const isMonotonic = (values: readonly number[]) =>
  values.every((value, index) => index === 0 || value >= values[index - 1]);

describe("mapFit", () => {
  it("takes a third of a wide viewport, capped by its height", () => {
    expect(mapFit({ width: 1200, height: 800 })).toBeCloseTo(288);
    expect(mapFit({ width: 1600, height: 1600 })).toBeCloseTo(528);
    expect(mapFit({ width: 600, height: 2000 })).toBeCloseTo(198);
  });

  it("takes .28 of the width below 600 px", () => {
    expect(mapFit({ width: 500, height: 900 })).toBeCloseTo(140);
    expect(mapFit({ width: 599, height: 2000 })).toBeCloseTo(167.72);
  });
});

describe("MapViewState", () => {
  it("starts at rest on the overview", () => {
    const state = makeState();

    expect(state.view()).toEqual({ x: 0, y: 0, z: 1 });
    expect(state.fit).toBeCloseTo(FIT);
    expect(state.moving).toBe(false);
    expect(state.atOverview).toBe(true);
    expect(state.canZoomOut).toBe(false);
    expect(state.canZoomIn).toBe(true);
  });

  it("converges on a wheel zoom goal without overshoot", () => {
    const state = makeState();

    state.zoomAt({ px: CURSOR.x, py: CURSOR.y, factor: WHEEL_FACTOR });

    const { goal } = state;
    const views = trace(state, 60);

    expect(isMonotonic(views.map((view) => view.z))).toBe(true);
    expect(isMonotonic(views.map((view) => view.x))).toBe(true);
    expect(Math.max(...views.map((view) => view.z))).toBeLessThanOrEqual(goal.z);
    expect(Math.max(...views.map((view) => view.x))).toBeLessThanOrEqual(goal.x);
    expect(state.view()).toEqual(goal);
    expect(state.moving).toBe(false);
  });

  it("converges on a pan goal without overshoot and settles exactly", () => {
    const state = zoomedTo(4);

    state.panBy(120, -80);

    const { goal } = state;
    const views = trace(state, 40);

    expect(isMonotonic(views.map((view) => view.x))).toBe(true);
    expect(isMonotonic(views.map((view) => -view.y))).toBe(true);
    expect(Math.max(...views.map((view) => view.x))).toBeLessThanOrEqual(goal.x);
    expect(settle(state)).toBe(0);
    expect(state.view()).toEqual(goal);
  });

  it("keeps the point under the cursor fixed during a smoothed wheel zoom", () => {
    const state = makeState();
    const world = worldOf(state.view(), CURSOR);

    state.zoomAt({ px: CURSOR.x, py: CURSOR.y, factor: WHEEL_FACTOR });

    const views = trace(state, 40);

    expect(drift(views, world)).toBeLessThan(1e-6);
    expect(views[39].z).toBeGreaterThan(1.6);
  });

  it("keeps the point under the fingers fixed during a trackpad pinch", () => {
    const state = zoomedTo(2);
    const world = worldOf(state.view(), CURSOR);

    state.zoomNow({ px: CURSOR.x, py: CURSOR.y, factor: 1.3 });
    state.zoomNow({ px: CURSOR.x, py: CURSOR.y, factor: 1.3 });

    expect(drift(trace(state, 40), world)).toBeLessThan(1e-6);
  });

  it("drops the anchor when a pan arrives mid-zoom", () => {
    const state = makeState();
    const world = worldOf(state.view(), CURSOR);

    state.zoomAt({ px: CURSOR.x, py: CURSOR.y, factor: WHEEL_FACTOR });
    state.panBy(0, 0);

    expect(drift(trace(state, 40), world)).toBeGreaterThan(1);
    expect(state.view()).toEqual(state.goal);
  });

  it("follows a pinch with τ 40 ms and a wheel with τ 85 ms", () => {
    const pinch = makeState();
    const wheel = makeState();

    pinch.zoomNow({ px: CURSOR.x, py: CURSOR.y, factor: 2 });
    wheel.zoomAt({ px: CURSOR.x, py: CURSOR.y, factor: 2 });
    pinch.step(FRAME_MS, FRAME_MS);
    wheel.step(FRAME_MS, FRAME_MS);

    expect(Math.log2(pinch.view().z)).toBeCloseTo(1 - Math.exp(-FRAME_MS / 40));
    expect(Math.log2(wheel.view().z)).toBeCloseTo(1 - Math.exp(-FRAME_MS / 85));
  });

  it("spreads trackpad pans evenly across frames", () => {
    const state = zoomedTo(4);
    const pxPerWorld = FIT * 4;

    const steps = Array.from({ length: 30 }, (_, frame) => {
      const before = state.view().x;
      const goalBefore = state.goal.x;

      if (frame % 2 === 0) {
        state.panBy(10, 0);
        state.panBy(10, 0);
      }

      state.step(FAST_FRAME_MS, (frame + 1) * FAST_FRAME_MS);

      return {
        moved: (state.view().x - before) * pxPerWorld,
        goalMoved: (state.goal.x - goalBefore) * pxPerWorld,
      };
    });
    const steady = steps.slice(10);

    expect(variation(steady.map((step) => step.goalMoved))).toBeGreaterThan(0.9);
    expect(variation(steady.map((step) => step.moved))).toBeLessThan(0.25);
    expect(steady.every((step) => step.moved > 0)).toBe(true);
  });

  it("leaves the camera alone for a zero or negative frame time", () => {
    const state = makeState();

    state.zoomAt({ px: CURSOR.x, py: CURSOR.y, factor: 2 });
    state.step(0, 0);
    state.step(-30, 0);

    expectView(state.view(), { x: 0, y: 0, z: 1 });
    expect(state.zoomVelocity).toBe(0);
    expect(state.moving).toBe(true);
  });

  it("reports zoom velocity in log zoom per second", () => {
    const zoomIn = makeState();

    zoomIn.zoomAt({ px: CURSOR.x, py: CURSOR.y, factor: WHEEL_FACTOR });
    zoomIn.step(FRAME_MS, FRAME_MS);

    expect(zoomIn.zoomVelocity).toBeCloseTo(0.35 * (Math.log(zoomIn.view().z) / (FRAME_MS / 1000)));

    const zoomOut = zoomedTo(4);

    zoomOut.zoomAt({ px: CURSOR.x, py: CURSOR.y, factor: 1 / 4 });
    trace(zoomOut, 3);

    expect(zoomOut.zoomVelocity).toBeLessThan(-0.35);
  });

  it("flies with a log-lerped zoom and a pan that leads by 10%", () => {
    const state = makeState();
    const to = { x: 0.3, y: -0.2, z: 4 };

    state.flyTo({ to, durMs: 1000, nowMs: 0 });

    for (const nowMs of [250, 500, 750, 900]) {
      const progress = nowMs / 1000;
      const pan = easeInOutCubic(Math.min(1, progress * 1.1));

      expect(state.step(FRAME_MS, nowMs)).toBe(true);
      expect(state.view().z).toBeCloseTo(Math.exp(Math.log(4) * easeInOutCubic(progress)), 10);
      expect(state.view().x).toBeCloseTo(0.3 * pan, 10);
      expect(state.view().y).toBeCloseTo(-0.2 * pan, 10);
      expect(pan).toBeGreaterThan(easeInOutCubic(progress));
    }

    state.step(FRAME_MS, 920);

    expect(state.view().x).toBeCloseTo(0.3, 12);
    expect(state.view().z).toBeLessThan(4);
    expect(state.step(FRAME_MS, 1000)).toBe(true);
    expect(state.view().z).toBeCloseTo(4, 10);
    expect(state.step(FRAME_MS, 1020)).toBe(false);
    expect(state.moving).toBe(false);
  });

  it("clamps a flight's destination", () => {
    const state = makeState();

    state.flyTo({ to: { x: 2, y: -2, z: 40 }, nowMs: 0 });

    expect(state.canZoomIn).toBe(false);

    state.step(FRAME_MS, 1100);

    expectView(state.view(), { x: 1.078_125, y: -1.078_125, z: 16 });
  });

  it("lands a flight within a millisecond under reduced motion", () => {
    const state = makeState(true);

    state.flyTo({ to: { x: 0.2, y: 0.1, z: 3 }, durMs: 1100, nowMs: 0 });
    state.step(FRAME_MS, 1);

    expectView(state.view(), { x: 0.2, y: 0.1, z: 3 });
  });

  it("flies back to the overview", () => {
    const state = zoomedTo(3);

    state.panBy(200, 100);
    settle(state);

    expect(state.atOverview).toBe(false);

    state.overview(0);

    expect(state.atOverview).toBe(true);

    state.step(FRAME_MS, 1100);

    expectView(state.view(), { x: 0, y: 0, z: 1 });
  });

  it("clamps the centre to ±1.15·(1 − 1/z) and the zoom to [1, 16]", () => {
    const state = zoomedTo(2);

    state.panBy(1e5, -1e5);

    expectView(state.goal, { x: 0.575, y: -0.575, z: 2 });

    state.zoomAt({ px: CURSOR.x, py: CURSOR.y, factor: 100 });

    expect(state.goal.z).toBe(16);
    expect(state.canZoomIn).toBe(false);

    state.zoomAt({ px: CURSOR.x, py: CURSOR.y, factor: 1e-4 });

    expectView(state.goal, { x: 0, y: 0, z: 1 });
    expect(state.canZoomOut).toBe(false);

    const overview = makeState();

    overview.panBy(500, 500);

    expectView(overview.goal, { x: 0, y: 0, z: 1 });
  });

  it("keeps a pinned camera inside the clamp while it eases", () => {
    const state = makeState();

    state.zoomAt({ px: VIEWPORT.width, py: VIEWPORT.height, factor: 3 });

    for (const view of trace(state, 60)) {
      const reach = 1.15 * (1 - 1 / view.z) + 1e-12;

      expect(Math.abs(view.x)).toBeLessThanOrEqual(reach);
      expect(Math.abs(view.y)).toBeLessThanOrEqual(reach);
    }
  });

  it("drags 1:1 against the pointer", () => {
    const state = zoomedTo(2);

    state.dragTo(30, -12);

    expect(state.view().x).toBeCloseTo(-30 / (FIT * 2), 12);
    expect(state.view().y).toBeCloseTo(12 / (FIT * 2), 12);
    expect(state.view()).toEqual(state.goal);
    expect(state.moving).toBe(false);
  });

  it("pinches 1:1 about the moving midpoint", () => {
    const state = zoomedTo(2);
    const zoomed = worldOf(state.view(), CURSOR);

    state.pinchTo({ mx: CURSOR.x, my: CURSOR.y, ratio: 1.5, dmx: 0, dmy: 0 });

    const after = screenOf(state.view(), zoomed);

    expect(state.view().z).toBeCloseTo(3, 12);
    expect(after.x).toBeCloseTo(CURSOR.x, 9);
    expect(after.y).toBeCloseTo(CURSOR.y, 9);
    expect(state.moving).toBe(false);

    const panned = worldOf(state.view(), CURSOR);

    state.pinchTo({ mx: CURSOR.x + 20, my: CURSOR.y - 10, ratio: 1, dmx: 20, dmy: -10 });

    const moved = screenOf(state.view(), panned);

    expect(moved.x).toBeCloseTo(CURSOR.x + 20, 9);
    expect(moved.y).toBeCloseTo(CURSOR.y - 10, 9);
    expect(state.moving).toBe(false);
  });
});
