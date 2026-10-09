import type { WheelActionOptions } from "./types";
import { describe, expect, it } from "vitest";
import { safariGestureStep, wheelAction } from "./input";

const VIEWPORT_H = 800;

const wheel = (input: Partial<WheelActionOptions>) =>
  wheelAction({
    deltaX: 0,
    deltaY: 0,
    deltaMode: 0,
    ctrlKey: false,
    viewportH: VIEWPORT_H,
    safariGesture: false,
    ...input,
  });

describe("wheelAction", () => {
  it("pinches on ctrl-wheel with e^(−dy·.01)", () => {
    expect(wheel({ deltaY: -8, ctrlKey: true })).toEqual({ kind: "pinch", factor: Math.exp(0.08) });
    expect(wheel({ deltaY: 100, ctrlKey: true })).toEqual({ kind: "pinch", factor: Math.exp(-1) });
  });

  it("ignores ctrl-wheel while a Safari gesture is active", () => {
    expect(wheel({ deltaY: -8, ctrlKey: true, safariGesture: true })).toEqual({ kind: "ignore" });
  });

  it("zooms on a mouse notch with e^(−dy·.0018)", () => {
    expect(wheel({ deltaY: 100 })).toEqual({ kind: "zoom", factor: Math.exp(-0.18) });
    expect(wheel({ deltaY: -120 })).toEqual({ kind: "zoom", factor: Math.exp(0.216) });
    expect(wheel({ deltaY: 3, deltaMode: 1 })).toEqual({
      kind: "zoom",
      factor: Math.exp(-48 * 0.0018),
    });
  });

  it("pans for trackpad-shaped deltas", () => {
    expect(wheel({ deltaY: 100.5 })).toEqual({ kind: "pan", dx: 0, dy: 100.5 });
    expect(wheel({ deltaY: 40 })).toEqual({ kind: "pan", dx: 0, dy: 40 });
    expect(wheel({ deltaX: 4, deltaY: 120 })).toEqual({ kind: "pan", dx: 4, dy: 120 });
  });

  it("passes the pan sign through unchanged", () => {
    expect(wheel({ deltaX: -12, deltaY: 30 })).toEqual({ kind: "pan", dx: -12, dy: 30 });
    expect(wheel({ deltaX: 12, deltaY: -30 })).toEqual({ kind: "pan", dx: 12, dy: -30 });
  });

  it("scales lines by 16 px and pages by the viewport height", () => {
    expect(wheel({ deltaX: 2, deltaY: 1, deltaMode: 1, ctrlKey: true })).toEqual({
      kind: "pinch",
      factor: Math.exp(-0.16),
    });
    expect(wheel({ deltaX: 0.5, deltaY: 1, deltaMode: 2 })).toEqual({
      kind: "pan",
      dx: 400,
      dy: VIEWPORT_H,
    });
    expect(wheel({ deltaX: 3, deltaY: 5, deltaMode: 7 })).toEqual({ kind: "pan", dx: 3, dy: 5 });
  });
});

describe("safariGestureStep", () => {
  it("zooms by the ratio to the previous scale", () => {
    const start = safariGestureStep({ phase: "start", previous: null, scale: 1 });
    const first = safariGestureStep({ phase: "change", previous: start.scale, scale: 1.2 });
    const second = safariGestureStep({ phase: "change", previous: first.scale, scale: 1.5 });

    expect(start).toEqual({ scale: 1, factor: null });
    expect(first).toEqual({ scale: 1.2, factor: 1.2 });
    expect(second.scale).toBe(1.5);
    expect(second.factor).toBeCloseTo(1.25);
  });

  it("ignores changes outside a gesture and clears on end", () => {
    expect(safariGestureStep({ phase: "change", previous: null, scale: 1.4 })).toEqual({
      scale: null,
      factor: null,
    });
    expect(safariGestureStep({ phase: "end", previous: 1.4, scale: 1.4 })).toEqual({
      scale: null,
      factor: null,
    });
  });
});
