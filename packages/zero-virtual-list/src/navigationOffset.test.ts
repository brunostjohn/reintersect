import { expect, test } from "vitest";
import { navigationOffset } from "./navigationOffset";

const geometry = {
  rowStart: 1000,
  rowHeight: 200,
  viewportHeight: 800,
  scrollHeight: 4000,
  insetTop: 40,
  insetBottom: 56,
};

test("centers a short reply between floating controls", () => {
  expect(navigationOffset(geometry)).toBe(708);
});

test("starts a tall reply below the top control instead of landing in its middle", () => {
  expect(navigationOffset({ ...geometry, rowHeight: 1200 })).toBe(960);
});

test("clamps first and final replies to the scrollable boundaries", () => {
  expect(navigationOffset({ ...geometry, rowStart: 0 })).toBe(0);
  expect(navigationOffset({ ...geometry, rowStart: 3800 })).toBe(3200);
});
