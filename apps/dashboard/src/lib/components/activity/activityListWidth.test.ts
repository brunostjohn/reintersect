import { describe, expect, it } from "vitest";
import {
  ACTIVITY_DETAIL_MIN_PX,
  ACTIVITY_LIST_WIDTH_DEFAULT_PX,
  ACTIVITY_LIST_WIDTH_MAX_PX,
  ACTIVITY_LIST_WIDTH_MIN_PX,
  ACTIVITY_LIST_WIDTH_STEP_PX,
  ACTIVITY_RESIZE_HANDLE_PX,
  activityListWidthFromSize,
  activityPaneSizes,
  clampActivityListWidth,
} from "./activityListWidth";

const GROUP_WIDTH = 1100 + ACTIVITY_RESIZE_HANDLE_PX;

const NARROWEST_SPLIT_PX = 768;

describe("activityPaneSizes", () => {
  it("turns the pixel widths into percentages of the space beside the handle", () => {
    const sizes = activityPaneSizes({
      width: ACTIVITY_LIST_WIDTH_DEFAULT_PX,
      groupWidth: GROUP_WIDTH,
    });

    expect(sizes.size).toBeCloseTo(32);
    expect(sizes.min).toBeCloseTo((ACTIVITY_LIST_WIDTH_MIN_PX / 1100) * 100);
    expect(sizes.max).toBeCloseTo((ACTIVITY_LIST_WIDTH_MAX_PX / 1100) * 100);
    expect(sizes.detailMin).toBeCloseTo((ACTIVITY_DETAIL_MIN_PX / 1100) * 100);
    expect(sizes.keyboardStep).toBeCloseTo((ACTIVITY_LIST_WIDTH_STEP_PX / 1100) * 100);
  });

  it("leaves room for the default list beside the narrowest detail at the narrowest split", () => {
    const sizes = activityPaneSizes({
      width: ACTIVITY_LIST_WIDTH_DEFAULT_PX,
      groupWidth: NARROWEST_SPLIT_PX,
    });

    expect(100 - sizes.detailMin).toBeGreaterThanOrEqual(sizes.size);
    expect(sizes.min).toBeLessThan(sizes.size);
  });

  it("never asks for more than the whole group in a narrow frame", () => {
    const sizes = activityPaneSizes({ width: ACTIVITY_LIST_WIDTH_MAX_PX, groupWidth: 300 });

    expect(sizes.size).toBe(100);
    expect(sizes.max).toBe(100);
  });
});

describe("activityListWidthFromSize", () => {
  it("round-trips a width through the pane percentage", () => {
    const { size } = activityPaneSizes({ width: 400, groupWidth: GROUP_WIDTH });

    expect(activityListWidthFromSize({ size, groupWidth: GROUP_WIDTH })).toBeCloseTo(400);
  });

  it("keeps the same pixel width when the window grows", () => {
    const { size } = activityPaneSizes({ width: 400, groupWidth: 1920 });

    expect(activityListWidthFromSize({ size, groupWidth: 1920 })).toBeCloseTo(400);
  });
});

describe("clampActivityListWidth", () => {
  it("holds a stored width inside the readable range", () => {
    expect(clampActivityListWidth(120)).toBe(ACTIVITY_LIST_WIDTH_MIN_PX);
    expect(clampActivityListWidth(900)).toBe(ACTIVITY_LIST_WIDTH_MAX_PX);
    expect(clampActivityListWidth(401.6)).toBe(402);
  });

  it("falls back to the default for a width that is not a number", () => {
    expect(clampActivityListWidth(Number.NaN)).toBe(ACTIVITY_LIST_WIDTH_DEFAULT_PX);
    expect(clampActivityListWidth(Number.POSITIVE_INFINITY)).toBe(ACTIVITY_LIST_WIDTH_DEFAULT_PX);
  });
});
