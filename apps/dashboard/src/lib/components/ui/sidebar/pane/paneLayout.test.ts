import { describe, expect, it } from "vitest";
import {
  SIDEBAR_WIDTH_DEFAULT_PX,
  SIDEBAR_WIDTH_MAX_PX,
  SIDEBAR_WIDTH_MIN_PX,
} from "$lib/preferences/sidebarLayout";
import { RESIZE_HANDLE_PX, sidebarPaneSizes, sidebarWidthFromSize } from "./paneLayout.ts";

const GROUP_WIDTH = 1440 + RESIZE_HANDLE_PX;

describe("sidebarPaneSizes", () => {
  it("turns the pixel widths into percentages of the space beside the handle", () => {
    const sizes = sidebarPaneSizes({ width: SIDEBAR_WIDTH_DEFAULT_PX, groupWidth: GROUP_WIDTH });

    expect(sizes.size).toBeCloseTo(20);
    expect(sizes.min).toBeCloseTo((SIDEBAR_WIDTH_MIN_PX / 1440) * 100);
    expect(sizes.max).toBeCloseTo((SIDEBAR_WIDTH_MAX_PX / 1440) * 100);
    expect(sizes.keyboardStep).toBeCloseTo((8 / 1440) * 100);
  });

  it("never asks for more than the whole group in a narrow frame", () => {
    const sizes = sidebarPaneSizes({ width: SIDEBAR_WIDTH_MAX_PX, groupWidth: 300 });

    expect(sizes.size).toBe(100);
    expect(sizes.max).toBe(100);
  });
});

describe("sidebarWidthFromSize", () => {
  it("round-trips a width through the pane percentage", () => {
    const { size } = sidebarPaneSizes({ width: 333, groupWidth: GROUP_WIDTH });

    expect(sidebarWidthFromSize({ size, groupWidth: GROUP_WIDTH })).toBeCloseTo(333);
  });

  it("keeps the same pixel width when the window grows", () => {
    const { size } = sidebarPaneSizes({ width: 333, groupWidth: 1920 });

    expect(sidebarWidthFromSize({ size, groupWidth: 1920 })).toBeCloseTo(333);
  });
});
