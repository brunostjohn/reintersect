import { describe, expect, it } from "vitest";
import {
  clampSidebarWidth,
  mergeSectionOrder,
  placeSection,
  SIDEBAR_WIDTH_DEFAULT_PX,
  SIDEBAR_WIDTH_MAX_PX,
  SIDEBAR_WIDTH_MIN_PX,
} from "$lib/preferences/sidebarLayout";
import { SIDEBAR_SECTION_KEYS } from "$lib/preferences/types";

describe("mergeSectionOrder", () => {
  it("falls back to the default order when nothing is saved", () => {
    expect(mergeSectionOrder([])).toEqual(SIDEBAR_SECTION_KEYS);
  });

  it("keeps a complete saved order as it is", () => {
    const saved = ["people", "agents", "circles", "favourites", "external"];

    expect(mergeSectionOrder(saved)).toEqual(saved);
  });

  it("slots a section the saved order never knew in after its default neighbour", () => {
    expect(mergeSectionOrder(["people", "circles", "favourites", "agents"])).toEqual([
      "people",
      "circles",
      "external",
      "favourites",
      "agents",
    ]);
  });

  it("puts a new first section at the top when nothing precedes it by default", () => {
    expect(mergeSectionOrder(["people", "circles", "external", "agents"])).toEqual([
      "favourites",
      "people",
      "circles",
      "external",
      "agents",
    ]);
  });

  it("drops unknown and repeated keys from the saved order", () => {
    expect(
      mergeSectionOrder(["agents", "bookmarks", "agents", "people", "circles", "", "favourites"]),
    ).toEqual(["agents", "people", "circles", "external", "favourites"]);
  });

  it("merges against a newer default list the same way", () => {
    const defaults = ["favourites", "circles", "people"] as const;

    expect(mergeSectionOrder(["people", "favourites"], defaults)).toEqual([
      "people",
      "favourites",
      "circles",
    ]);
  });
});

describe("placeSection", () => {
  const order = ["favourites", "circles", "external", "agents", "people"] as const;

  it("moves a section before an anchor", () => {
    expect(placeSection({ order, key: "people", anchor: "circles", edge: "before" })).toEqual([
      "favourites",
      "people",
      "circles",
      "external",
      "agents",
    ]);
  });

  it("moves a section after an anchor past a hidden neighbour", () => {
    expect(placeSection({ order, key: "circles", anchor: "agents", edge: "after" })).toEqual([
      "favourites",
      "external",
      "agents",
      "circles",
      "people",
    ]);
  });

  it("returns the same order for a drop that changes nothing", () => {
    expect(placeSection({ order, key: "circles", anchor: "external", edge: "before" })).toBe(order);
    expect(placeSection({ order, key: "circles", anchor: "circles", edge: "after" })).toBe(order);
  });
});

describe("clampSidebarWidth", () => {
  it("keeps widths inside the range and rounds to whole pixels", () => {
    expect(clampSidebarWidth(300.4)).toBe(300);
    expect(clampSidebarWidth(SIDEBAR_WIDTH_MIN_PX)).toBe(SIDEBAR_WIDTH_MIN_PX);
  });

  it("snaps widths outside the range back to the nearest limit", () => {
    expect(clampSidebarWidth(120)).toBe(SIDEBAR_WIDTH_MIN_PX);
    expect(clampSidebarWidth(900)).toBe(SIDEBAR_WIDTH_MAX_PX);
  });

  it("falls back to the default width for values that are not numbers", () => {
    expect(clampSidebarWidth(Number.NaN)).toBe(SIDEBAR_WIDTH_DEFAULT_PX);
    expect(clampSidebarWidth(Number.POSITIVE_INFINITY)).toBe(SIDEBAR_WIDTH_DEFAULT_PX);
  });
});
