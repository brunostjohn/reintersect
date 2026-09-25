import { expect, test } from "vitest";
import { ensureVisibleOffset, navigationOffset } from "./navigationOffset";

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

test("leaves visible replies in place, including a tall reply spanning the viewport", () => {
  expect(ensureVisibleOffset({ ...geometry, scrollOffset: 900 })).toBe(900);
  expect(ensureVisibleOffset({ ...geometry, rowHeight: 1200, scrollOffset: 1100 })).toBe(1100);
});

test("reveals replies obscured by either floating surface with only the necessary movement", () => {
  expect(ensureVisibleOffset({ ...geometry, scrollOffset: 1000 })).toBe(960);
  expect(ensureVisibleOffset({ ...geometry, scrollOffset: 400 })).toBe(456);
});

test("reveals the start of an offscreen tall reply and clamps to scroll boundaries", () => {
  expect(ensureVisibleOffset({ ...geometry, rowHeight: 1200, scrollOffset: 0 })).toBe(960);
  expect(ensureVisibleOffset({ ...geometry, rowStart: 0, scrollOffset: 100 })).toBe(0);
  expect(ensureVisibleOffset({ ...geometry, rowStart: 3900, scrollOffset: 0 })).toBe(3200);
});
