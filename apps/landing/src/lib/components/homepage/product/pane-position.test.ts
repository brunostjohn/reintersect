import { describe, expect, it } from "vitest";
import { visiblePanePosition } from "./pane-position";

describe("product pane reading position", () => {
  const viewport = { viewport: 500, maximum: 900, padding: 20 };

  it("leaves a visible action and card in place", () => {
    expect(visiblePanePosition({ ...viewport, top: 380, height: 36, current: 0 })).toBe(0);
    expect(visiblePanePosition({ ...viewport, top: 80, height: 260, current: 0 })).toBe(0);
  });

  it("scrolls only enough to reveal the bottom of a new message", () => {
    expect(visiblePanePosition({ ...viewport, top: 600, height: 140, current: 200 })).toBe(260);
  });

  it("preserves the beginning of a message taller than the viewport", () => {
    expect(visiblePanePosition({ ...viewport, top: 600, height: 560, current: 200 })).toBe(580);
  });

  it("returns to earlier content without exceeding document bounds", () => {
    expect(visiblePanePosition({ ...viewport, top: 10, height: 100, current: 600 })).toBe(0);
  });
});

it("centres a target in the viewport when asked", () => {
  expect(
    visiblePanePosition({
      top: 1000,
      height: 40,
      current: 0,
      viewport: 600,
      maximum: 2000,
      padding: 24,
      centre: true,
    }),
  ).toBe(720);
  expect(
    visiblePanePosition({
      top: 100,
      height: 40,
      current: 0,
      viewport: 600,
      maximum: 2000,
      padding: 24,
      centre: true,
    }),
  ).toBe(0);
});
