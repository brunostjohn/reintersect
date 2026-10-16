import { describe, expect, it } from "vitest";
import { menuWindow, SLASH_MENU_ROW_PX, scrollTopRevealing } from "./menuWindow";

describe("menuWindow", () => {
  it("renders a bounded first page before the viewport is measured", () => {
    expect(menuWindow({ count: 300, scrollTop: 0, viewportHeight: 0 })).toEqual({
      start: 0,
      end: 12,
    });
    expect(menuWindow({ count: 3, scrollTop: 0, viewportHeight: 0 })).toEqual({ start: 0, end: 3 });
  });

  it("renders the visible rows plus overscan around the scroll position", () => {
    const viewportHeight = 10 * SLASH_MENU_ROW_PX;

    expect(menuWindow({ count: 300, scrollTop: 0, viewportHeight })).toEqual({
      start: 0,
      end: 14,
    });
    expect(
      menuWindow({ count: 300, scrollTop: 100 * SLASH_MENU_ROW_PX + 10, viewportHeight }),
    ).toEqual({ start: 96, end: 115 });
    expect(menuWindow({ count: 300, scrollTop: 295 * SLASH_MENU_ROW_PX, viewportHeight })).toEqual({
      start: 291,
      end: 300,
    });
  });
});

describe("scrollTopRevealing", () => {
  const viewportHeight = 5 * SLASH_MENU_ROW_PX;

  it("keeps the scroll position when the row is already visible", () => {
    expect(scrollTopRevealing({ index: 2, scrollTop: 0, viewportHeight })).toBe(0);
  });

  it("scrolls up to a row above and down to a row below", () => {
    expect(scrollTopRevealing({ index: 1, scrollTop: 4 * SLASH_MENU_ROW_PX, viewportHeight })).toBe(
      SLASH_MENU_ROW_PX,
    );
    expect(scrollTopRevealing({ index: 9, scrollTop: 0, viewportHeight })).toBe(
      5 * SLASH_MENU_ROW_PX,
    );
  });
});
