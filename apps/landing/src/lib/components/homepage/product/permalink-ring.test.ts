import { describe, expect, it } from "vitest";
import { PERMALINK_RING_MS, permalinkRingAlphaAt, permalinkRingShadow } from "./permalink-ring";

describe("permalink ring", () => {
  it("stays dark before the clause lands and after the pulse ends", () => {
    expect(permalinkRingAlphaAt(-1)).toBe(0);
    expect(permalinkRingAlphaAt(0)).toBe(0);
    expect(permalinkRingAlphaAt(PERMALINK_RING_MS)).toBe(0);
    expect(permalinkRingAlphaAt(6000)).toBe(0);
  });

  it("reaches the transcribed stops of the dashboard keyframes", () => {
    expect(permalinkRingAlphaAt(400)).toBeCloseTo(1);
    expect(permalinkRingAlphaAt(1200)).toBeCloseTo(0.55);
    expect(permalinkRingAlphaAt(2000)).toBeCloseTo(1);
    expect(permalinkRingAlphaAt(2800)).toBeCloseTo(0.55);
    expect(permalinkRingAlphaAt(3600)).toBeCloseTo(1);
    expect(permalinkRingAlphaAt(4500)).toBeCloseTo(0.25);
  });

  it("stays finite inside the visible range across the whole pulse", () => {
    const samples = Array.from({ length: 501 }, (_, index) =>
      permalinkRingAlphaAt((index * PERMALINK_RING_MS) / 500),
    );

    expect(samples.every((alpha) => Number.isFinite(alpha) && alpha >= 0 && alpha <= 1)).toBe(true);
  });

  it("paints the app's inset ring", () => {
    const shadow = permalinkRingShadow(1);

    expect(shadow).toContain("#a48bfa");
    expect(shadow).toContain("inset 0 0 0 2px");
  });
});
