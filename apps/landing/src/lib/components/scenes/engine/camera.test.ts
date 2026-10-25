import type { CameraViewport } from "./types";
import { describe, expect, it } from "vitest";
import {
  CAMERA_MARGIN,
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  canvasBox,
  framedCamera,
  interpolateCamera,
  overviewCamera,
  projectCenterX,
} from "./camera";

const desktop = (width: number): CameraViewport => ({
  width,
  height: (width * CANVAS_HEIGHT) / CANVAS_WIDTH,
  compact: false,
  canvasWidth: CANVAS_WIDTH,
  canvasHeight: CANVAS_HEIGHT,
});

const phone = (canvasHeight: number): CameraViewport => ({
  width: 390,
  height: 600,
  compact: true,
  canvasWidth: 390,
  canvasHeight,
});

describe("overview camera", () => {
  it("fits the native canvas to the frame width on desktop", () => {
    expect(overviewCamera(desktop(1000))).toEqual({ x: 0, y: 0, scale: 0.781_25 });
  });

  it("renders the compact canvas at its own width from the top", () => {
    expect(overviewCamera(phone(1400))).toEqual({ x: 0, y: 0, scale: 1 });
  });
});

describe("framed camera", () => {
  it("keeps a visible target still at the overview zoom", () => {
    const viewport = desktop(1000);
    const from = overviewCamera(viewport);

    expect(
      framedCamera({ from, box: { x: 400, y: 300, width: 200, height: 40 }, viewport, zoom: 1 }),
    ).toEqual(from);
  });

  it("zooms around the target so it keeps its place in the frame", () => {
    const viewport = desktop(1000);
    const from = overviewCamera(viewport);
    const box = { x: 600, y: 390, width: 80, height: 40 };
    const framed = framedCamera({ from, box, viewport, zoom: 1.6 });

    expect(framed.scale).toBeCloseTo(1.25);
    expect(framed.x + 640 * framed.scale).toBeCloseTo(from.x + 640 * from.scale);
    expect(framed.y + 410 * framed.scale).toBeCloseTo(from.y + 410 * from.scale);
  });

  it("travels only as far as needed to reveal a clipped target", () => {
    const viewport = desktop(1000);
    const from = { x: -200, y: -100, scale: 1.25 };
    const framed = framedCamera({
      from,
      box: { x: 900, y: 300, width: 100, height: 40 },
      viewport,
      zoom: 1.6,
    });

    expect(framed.x).toBeCloseTo(-274);
    expect(framed.x + 1000 * framed.scale).toBeCloseTo(1000 - CAMERA_MARGIN.desktop);
    expect(framed.y).toBeCloseTo(-100);
  });

  it("never pans past the canvas edges", () => {
    const viewport = desktop(1000);
    const framed = framedCamera({
      from: overviewCamera(viewport),
      box: { x: 0, y: 0, width: 120, height: 40 },
      viewport,
      zoom: 1.8,
    });

    expect(framed.x).toBeLessThanOrEqual(0);
    expect(framed.y).toBeLessThanOrEqual(0);
    expect(framed.x + CANVAS_WIDTH * framed.scale).toBeGreaterThanOrEqual(1000);
  });

  it("caps the zoom so a wide target still fits with its margin", () => {
    const viewport = desktop(1000);
    const framed = framedCamera({
      from: overviewCamera(viewport),
      box: { x: 288, y: 100, width: 900, height: 200 },
      viewport,
      zoom: 1.8,
    });

    expect(framed.scale).toBeCloseTo((1000 - CAMERA_MARGIN.desktop * 2) / 900);
  });

  it("moves the compact camera along Y only and shows the start of a tall target", () => {
    const viewport = phone(2000);
    const framed = framedCamera({
      from: overviewCamera(viewport),
      box: { x: 16, y: 800, width: 358, height: 900 },
      viewport,
      zoom: 1.6,
    });

    expect(framed).toEqual({ x: 0, y: CAMERA_MARGIN.compact - 800, scale: 1 });
  });

  it("brings a compact target below the fold just into view", () => {
    const viewport = phone(2000);
    const framed = framedCamera({
      from: overviewCamera(viewport),
      box: { x: 16, y: 900, width: 358, height: 120 },
      viewport,
      zoom: 1,
    });

    expect(framed.y + 1020).toBeCloseTo(600 - CAMERA_MARGIN.compact);
  });
});

describe("camera interpolation and reporting", () => {
  it("interpolates position and scale linearly", () => {
    expect(
      interpolateCamera({
        from: { x: 0, y: 0, scale: 1 },
        to: { x: -100, y: -40, scale: 2 },
        progress: 0.5,
      }),
    ).toEqual({ x: -50, y: -20, scale: 1.5 });
  });

  it("projects a target centre into the frame and drops it when offscreen", () => {
    const box = { x: 600, y: 100, width: 80, height: 20 };

    expect(projectCenterX({ view: { x: 0, y: 0, scale: 0.5 }, box, width: 640 })).toBeCloseTo(0.5);
    expect(projectCenterX({ view: { x: -900, y: 0, scale: 1 }, box, width: 640 })).toBeNull();
  });

  it("converts a measured rect into native canvas coordinates", () => {
    expect(
      canvasBox({
        camera: { left: 100, top: 50, width: 640 },
        target: { left: 300, top: 150, width: 50, height: 20 },
        layoutWidth: 1280,
      }),
    ).toEqual({ x: 400, y: 200, width: 100, height: 40 });
  });
});
