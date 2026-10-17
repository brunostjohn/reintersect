/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { SearchGlassStage } from "@/components/tabBar/types";
import {
  returnCapsule,
  returnGlyphCentre,
  SEARCH_FIELD_HEIGHT,
  searchCoverTop,
  searchGlassShapes,
  searchToolbarInset,
} from "@/components/tabBar/searchMorphFrames";
import { TAB_ROW_INSET } from "@/components/tabBar/tabSlotGeometry";
import { TAB_BAR_HEIGHT, tabBarBottomOffset } from "@/lib/tabBar/geometry";

const PHONE = { windowWidth: 440, windowHeight: 956, safeBottom: 34 };

const shapesAt = (stage: SearchGlassStage, width = PHONE.windowWidth) =>
  Object.fromEntries(
    searchGlassShapes({ ...PHONE, windowWidth: width, stage }).map((shape) => [shape.id, shape]),
  );

describe("searchGlassShapes", () => {
  it("starts on the bar and its detached search circle", () => {
    const shapes = shapesAt("bar");
    const y = 956 - tabBarBottomOffset(34) - TAB_BAR_HEIGHT;

    expect(shapes.lead).toEqual({ id: "lead", x: 16, y, width: 440 - 32 - 12 - 56, height: 56 });
    expect(shapes.search).toEqual({ id: "search", x: 368, y, width: 56, height: 56 });
    expect(shapes.cancel).toBeUndefined();
  });

  it("matches the native unfocused toolbar measured on the 440pt simulator", () => {
    const shapes = shapesAt("unfocused");

    expect(shapes.lead).toEqual({ id: "lead", x: 28, y: 880, width: 48, height: 48 });
    expect(shapes.search).toEqual({ id: "search", x: 96, y: 880, width: 316, height: 48 });
    expect(shapes.cancel).toBeUndefined();
  });

  it("matches the native focused toolbar, field first and the X circle trailing", () => {
    const shapes = shapesAt("focused");

    expect(shapes.search).toEqual({ id: "search", x: 28, y: 880, width: 324, height: 48 });
    expect(shapes.cancel).toEqual({ id: "cancel", x: 364, y: 880, width: 48, height: 48 });
    expect(shapes.lead).toBeUndefined();
  });

  it.each([375, 402, 440])("only stretches the field at %ipt", (width) => {
    const narrow = shapesAt("unfocused", 375);
    const current = shapesAt("unfocused", width);
    const focused = shapesAt("focused", width);

    expect(current.search.width - narrow.search.width).toBe(width - 375);
    expect(current.lead).toEqual(narrow.lead);
    expect(focused.cancel.x + focused.cancel.width).toBe(width - 28);
  });

  it("keeps the toolbar on the bar's baseline without a home indicator", () => {
    const shapes = searchGlassShapes({ ...PHONE, safeBottom: 0, stage: "unfocused" });

    expect(searchToolbarInset(0)).toBe(tabBarBottomOffset(0));
    expect(shapes[0].y).toBe(956 - tabBarBottomOffset(0) - SEARCH_FIELD_HEIGHT);
  });
});

describe("return tab glyph and capsule", () => {
  it("sits on the return tab's slot in the bar", () => {
    expect(returnGlyphCentre({ stage: "bar", slot: 0, slotWidth: 82 })).toBe(TAB_ROW_INSET + 41);
    expect(returnGlyphCentre({ stage: "bar", slot: 2, slotWidth: 82 })).toBe(
      TAB_ROW_INSET + 82 * 2.5,
    );
    expect(returnCapsule({ stage: "bar", slot: 1, slotWidth: 82 })).toEqual({
      x: TAB_ROW_INSET + 4 + 82,
      width: 74,
      height: 44,
    });
  });

  it("centres in the return circle on the toolbar and when the tab is not in the bar", () => {
    const circle = SEARCH_FIELD_HEIGHT / 2;

    expect(returnGlyphCentre({ stage: "unfocused", slot: 0, slotWidth: 82 })).toBe(circle);
    expect(returnGlyphCentre({ stage: "bar", slot: -1, slotWidth: 82 })).toBe(circle);
    expect(returnCapsule({ stage: "unfocused", slot: 0, slotWidth: 82 })).toEqual({
      x: 4,
      width: 40,
      height: 40,
    });
  });
});

describe("searchCoverTop", () => {
  it("covers from just above the highest shape", () => {
    expect(searchCoverTop(searchGlassShapes({ ...PHONE, stage: "focused" }))).toBe(880 - 32);
  });
});
