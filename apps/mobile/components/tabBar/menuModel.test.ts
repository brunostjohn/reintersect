/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { TabBarItem, TabItemTarget } from "@/components/tabBar/types";
import type { TabEntryId } from "@/lib/tabBar/types";
import { currentEntryId, lookupItems, menuHasBadge, menuRows } from "@/components/tabBar/menuModel";

const item = (id: TabEntryId, target: TabItemTarget, badge?: string): TabBarItem => ({
  id,
  label: id,
  testID: `tab-${id}`,
  visual: { type: "emoji", emoji: "•" },
  target,
  badge,
});

const HOME = item("home", { type: "tab", route: "(home)" });
const INBOX = item("inbox", { type: "tab", route: "(inbox)" }, "3");
const DRAFTS = item("drafts", { type: "link", path: "/drafts" });
const SETTINGS = item("settings", { type: "link", path: "/settings" });
const CIRCLE = item("circle:c1", { type: "link", path: "/circle/frens" });
const PERSON = item("person:p1", { type: "link", path: "/person/p1" });

describe("lookupItems", () => {
  it("keeps entries that resolve, in order", () => {
    const byId = new Map([HOME, CIRCLE].map((entry) => [entry.id, entry]));

    expect(lookupItems(["circle:c1", "person:gone", "home"], byId)).toEqual([CIRCLE, HOME]);
  });
});

describe("menuRows", () => {
  it("marks where each group starts and ends with Edit tab bar", () => {
    const rows = menuRows([DRAFTS, SETTINGS, CIRCLE, PERSON]);

    expect(
      rows.map((row) => (row.type === "item" ? [row.item.id, row.groupStart] : "edit")),
    ).toEqual([
      ["drafts", false],
      ["settings", false],
      ["circle:c1", true],
      ["person:p1", true],
      "edit",
    ]);
  });

  it("still offers Edit tab bar when the menu is empty", () => {
    expect(menuRows([])).toEqual([{ type: "edit" }]);
  });
});

describe("currentEntryId", () => {
  it("prefers a link whose screen is showing", () => {
    expect(
      currentEntryId({
        items: [HOME, CIRCLE],
        pathname: "/circle/frens",
        focusedRoute: "(home)",
      }),
    ).toBe("circle:c1");
  });

  it("falls back to the focused tab", () => {
    expect(
      currentEntryId({ items: [HOME, INBOX, CIRCLE], pathname: "/", focusedRoute: "(inbox)" }),
    ).toBe("inbox");
  });

  it("is undefined on the Search tab", () => {
    expect(
      currentEntryId({ items: [HOME, INBOX], pathname: "/", focusedRoute: "(search)" }),
    ).toBeUndefined();
  });
});

describe("menuHasBadge", () => {
  it("is true when a menu entry carries a badge", () => {
    expect(menuHasBadge([DRAFTS, INBOX])).toBe(true);
    expect(menuHasBadge([DRAFTS])).toBe(false);
  });
});
