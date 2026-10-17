/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { TabBarItem, TabMenuRowModel } from "@/components/tabBar/types";
import type { TabEntryId } from "@/lib/tabBar/types";
import {
  menuLayout,
  menuRowUnder,
  menuViewportHeight,
  TAB_MENU_SEPARATOR_HEIGHT,
} from "@/components/tabBar/menuLayout";
import { TAB_MENU_PADDING, TAB_MENU_ROW_HEIGHT } from "@/lib/tabBar/geometry";

const item = (id: TabEntryId): TabBarItem => ({
  id,
  label: id,
  testID: `tab-${id}`,
  visual: { type: "emoji", emoji: "•" },
  target: { type: "link", path: `/${id}` },
});

const row = (id: TabEntryId, groupStart = false): TabMenuRowModel => ({
  type: "item",
  item: item(id),
  groupStart,
});

const ROWS: ReadonlyArray<TabMenuRowModel> = [
  row("drafts"),
  row("settings"),
  row("circle:launch", true),
  { type: "edit" },
];

describe("menuLayout", () => {
  it("stacks rows and opens a separator gap before each new group", () => {
    const { tops } = menuLayout(ROWS);

    expect(tops).toEqual([
      0,
      TAB_MENU_ROW_HEIGHT,
      TAB_MENU_ROW_HEIGHT * 2 + TAB_MENU_SEPARATOR_HEIGHT,
      TAB_MENU_ROW_HEIGHT * 3 + TAB_MENU_SEPARATOR_HEIGHT,
    ]);
  });

  it("measures the content with the separators and the padding", () => {
    expect(menuLayout(ROWS).contentHeight).toBe(
      TAB_MENU_ROW_HEIGHT * 4 + TAB_MENU_SEPARATOR_HEIGHT + TAB_MENU_PADDING * 2,
    );
  });

  it("gives separator gaps 8pt on each side of a 1pt line", () => {
    expect(TAB_MENU_SEPARATOR_HEIGHT).toBe(17);
  });
});

describe("menuViewportHeight", () => {
  it("fits the content, capped to the room above the bar", () => {
    expect(menuViewportHeight({ contentHeight: 200, available: 800 })).toBe(200);
    expect(menuViewportHeight({ contentHeight: 900, available: 500 })).toBe(500);
    expect(menuViewportHeight({ contentHeight: 200, available: -20 })).toBe(0);
  });
});

describe("menuRowUnder", () => {
  const { tops } = menuLayout(ROWS);
  const frame = { contentTop: 100, viewportTop: 92, viewportBottom: 400, tops };

  it("finds the row under the finger", () => {
    expect(menuRowUnder({ ...frame, y: 101 })).toBe(0);
    expect(menuRowUnder({ ...frame, y: 100 + TAB_MENU_ROW_HEIGHT + 4 })).toBe(1);
    expect(menuRowUnder({ ...frame, y: 100 + (tops[2] ?? 0) + 1 })).toBe(2);
  });

  it("highlights nothing over a separator gap", () => {
    expect(menuRowUnder({ ...frame, y: 100 + TAB_MENU_ROW_HEIGHT * 2 + 8 })).toBe(-1);
  });

  it("highlights nothing outside the viewport or past the last row", () => {
    expect(menuRowUnder({ ...frame, y: 90 })).toBe(-1);
    expect(menuRowUnder({ ...frame, y: 401 })).toBe(-1);
    expect(menuRowUnder({ ...frame, contentTop: 0, y: 399 })).toBe(-1);
  });
});
