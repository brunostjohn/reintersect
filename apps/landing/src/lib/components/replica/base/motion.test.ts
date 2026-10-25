import { describe, expect, it } from "vitest";
import { arrivalOpen, arrivalStyle, NAVIGATION_PULSE_MS, navigationPulse } from "./motion";

describe("navigationPulse", () => {
  it("follows the dashboard's chat-row-pulse keyframes", () => {
    expect(navigationPulse(0)).toBe(0);
    expect(navigationPulse(NAVIGATION_PULSE_MS * 0.18)).toBeCloseTo(1);
    expect(navigationPulse(NAVIGATION_PULSE_MS * 0.36)).toBeCloseTo(0.35);
    expect(navigationPulse(NAVIGATION_PULSE_MS * 0.54)).toBeCloseTo(1);
    expect(navigationPulse(NAVIGATION_PULSE_MS * 0.86)).toBeCloseTo(0.7);
    expect(navigationPulse(NAVIGATION_PULSE_MS)).toBe(0);
  });

  it("stays dark before it starts and after it ends", () => {
    expect(navigationPulse(-200)).toBe(0);
    expect(navigationPulse(NAVIGATION_PULSE_MS + 200)).toBe(0);
  });
});

describe("arrival", () => {
  it("opens the row fully before any content shows", () => {
    const opacity = Number(/opacity: ([^;]+);/.exec(arrivalStyle(0.45) ?? "")?.[1]);

    expect(arrivalOpen(0.45)).toBe(1);
    expect(opacity).toBeCloseTo(0);
  });

  it("settles to no inline style", () => {
    expect(arrivalOpen(1)).toBe(1);
    expect(arrivalStyle(1)).toBeUndefined();
  });
});
