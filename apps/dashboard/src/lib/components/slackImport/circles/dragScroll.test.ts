import { describe, expect, it } from "vitest";
import { EDGE_ZONE_PX, edgeScrollStep, MAX_SCROLL_STEP_PX } from "./dragScroll";

const BOUNDS = { top: 100, bottom: 500, left: 0, right: 320 };

describe("edgeScrollStep", () => {
  it("stays still away from the edges and outside the list", () => {
    expect(edgeScrollStep(BOUNDS, { x: 160, y: 300 })).toBe(0);
    expect(edgeScrollStep(BOUNDS, { x: 400, y: 110 })).toBe(0);
    expect(edgeScrollStep(BOUNDS, { x: 160, y: 90 })).toBe(0);
    expect(edgeScrollStep(BOUNDS, { x: 160, y: 510 })).toBe(0);
  });

  it("scrolls up near the top and down near the bottom, faster closer to the edge", () => {
    expect(edgeScrollStep(BOUNDS, { x: 160, y: 100 })).toBe(-MAX_SCROLL_STEP_PX);
    expect(edgeScrollStep(BOUNDS, { x: 160, y: 500 })).toBe(MAX_SCROLL_STEP_PX);

    const near = edgeScrollStep(BOUNDS, { x: 160, y: 500 - 5 });
    const far = edgeScrollStep(BOUNDS, { x: 160, y: 500 - EDGE_ZONE_PX + 5 });

    expect(near).toBeGreaterThan(far);
    expect(far).toBeGreaterThan(0);
    expect(edgeScrollStep(BOUNDS, { x: 160, y: 100 + EDGE_ZONE_PX })).toBe(0);
  });
});
