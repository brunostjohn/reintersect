/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { EditorRowId } from "@/lib/tabBar/layout";
import type { TabDestinationKey } from "@/lib/tabBar/types";
import { Option } from "effect";
import {
  DEFAULT_TAB_BAR_LAYOUT,
  decodeStoredTabBarLayout,
  EDITOR_SEPARATOR,
  editorOrder,
  editorSlot,
  entryKind,
  layoutFromEditorOrder,
  moveEditorRow,
  resolveTabBar,
  sameLayout,
  stepEditorRow,
} from "@/lib/tabBar/layout";

const UNREADY: ReadonlySet<TabDestinationKey> = new Set(["allCircles", "allPeople"]);
const available = (key: TabDestinationKey) => !UNREADY.has(key);
const everything = () => true;

describe("resolveTabBar", () => {
  it("shows Home, Inbox and Agents in the bar and the ready destinations in the menu by default", () => {
    const resolved = resolveTabBar({
      stored: DEFAULT_TAB_BAR_LAYOUT,
      available,
      pinned: [],
      pinsReady: true,
    });

    expect(resolved.bar).toEqual(["home", "inbox", "agents"]);
    expect(resolved.menu).toEqual(["drafts", "settings"]);
  });

  it("lists pinned circles, people and agent chats after the destinations", () => {
    const resolved = resolveTabBar({
      stored: DEFAULT_TAB_BAR_LAYOUT,
      available: everything,
      pinned: ["circle:c1", "person:p1", "agentChat:a1"],
      pinsReady: true,
    });

    expect(resolved.menu).toEqual([
      "allCircles",
      "allPeople",
      "drafts",
      "settings",
      "circle:c1",
      "person:p1",
      "agentChat:a1",
    ]);
  });

  it("keeps a pinned circle in the bar and out of the menu", () => {
    const resolved = resolveTabBar({
      stored: { bar: ["home", "circle:c1", "inbox"], menu: ["agents", "drafts", "settings"] },
      available,
      pinned: ["circle:c1", "person:p1"],
      pinsReady: true,
    });

    expect(resolved.bar).toEqual(["home", "circle:c1", "inbox"]);
    expect(resolved.menu).toEqual(["agents", "drafts", "settings", "person:p1"]);
  });

  it("drops a bar pin that no longer resolves and refills the bar to its minimum", () => {
    const resolved = resolveTabBar({
      stored: { bar: ["home", "circle:gone"], menu: ["inbox", "agents", "drafts", "settings"] },
      available,
      pinned: [],
      pinsReady: true,
    });

    expect(resolved.bar).toEqual(["home", "inbox"]);
    expect(resolved.menu).toEqual(["agents", "drafts", "settings"]);
  });

  it("keeps a bar pin while pins are still loading", () => {
    const resolved = resolveTabBar({
      stored: { bar: ["home", "person:p9"], menu: [] },
      available,
      pinned: [],
      pinsReady: false,
    });

    expect(resolved.bar).toEqual(["home", "person:p9"]);
  });

  it("puts Home back, removes duplicates and caps the bar at four", () => {
    const resolved = resolveTabBar({
      stored: {
        bar: ["inbox", "inbox", "agents", "drafts", "settings", "circle:c1"],
        menu: [],
      },
      available,
      pinned: ["circle:c1"],
      pinsReady: true,
    });

    expect(resolved.bar).toEqual(["home", "inbox", "agents", "drafts"]);
    expect(resolved.menu).toEqual(["settings", "circle:c1"]);
  });

  it("hides destinations whose screen is not ready, even when stored in the bar", () => {
    const resolved = resolveTabBar({
      stored: { bar: ["home", "allCircles", "agents"], menu: ["inbox"] },
      available,
      pinned: [],
      pinsReady: true,
    });

    expect(resolved.bar).toEqual(["home", "agents"]);
    expect(resolved.menu).toEqual(["inbox", "drafts", "settings"]);
  });
});

describe("editor order", () => {
  const resolved = resolveTabBar({
    stored: DEFAULT_TAB_BAR_LAYOUT,
    available,
    pinned: ["circle:c1"],
    pinsReady: true,
  });

  it("splits the bar from the menu with a separator", () => {
    expect(editorOrder(resolved)).toEqual([
      "home",
      "inbox",
      "agents",
      EDITOR_SEPARATOR,
      "drafts",
      "settings",
      "circle:c1",
    ]);
  });

  it("moves a pinned circle into the bar", () => {
    const order = moveEditorRow(editorOrder(resolved), "circle:c1", 2);

    expect(Option.getOrNull(layoutFromEditorOrder(order))).toEqual({
      bar: ["home", "inbox", "circle:c1", "agents"],
      menu: ["drafts", "settings"],
    });
  });

  it("moves Agents into the menu at the chosen position", () => {
    const order = moveEditorRow(editorOrder(resolved), "agents", 4);

    expect(Option.getOrNull(layoutFromEditorOrder(order))).toEqual({
      bar: ["home", "inbox"],
      menu: ["drafts", "agents", "settings"],
    });
  });

  it("refuses to move Home out of the bar", () => {
    const order = moveEditorRow(editorOrder(resolved), "home", 4);

    expect(Option.isNone(layoutFromEditorOrder(order))).toBe(true);
  });

  it("refuses a bar with fewer than two or more than four entries", () => {
    const tooFew: ReadonlyArray<EditorRowId> = ["home", EDITOR_SEPARATOR, "inbox", "agents"];
    const tooMany: ReadonlyArray<EditorRowId> = [
      "home",
      "inbox",
      "agents",
      "drafts",
      "settings",
      EDITOR_SEPARATOR,
    ];

    expect(Option.isNone(layoutFromEditorOrder(tooFew))).toBe(true);
    expect(Option.isNone(layoutFromEditorOrder(tooMany))).toBe(true);
  });

  it("steps a row across the separator", () => {
    const order = stepEditorRow(editorOrder(resolved), "drafts", "up");

    expect(Option.getOrNull(layoutFromEditorOrder(order))).toEqual({
      bar: ["home", "inbox", "agents", "drafts"],
      menu: ["settings"],
    });
  });

  it("leaves the order alone when stepping past either end or an unknown row", () => {
    const order = editorOrder(resolved);

    expect(stepEditorRow(order, "home", "up")).toEqual(order);
    expect(stepEditorRow(order, "circle:c1", "down")).toEqual(order);
    expect(stepEditorRow(order, "person:nobody", "down")).toEqual(order);
  });
});

describe("decodeStoredTabBarLayout", () => {
  it("decodes a stored layout", () => {
    const raw = JSON.stringify({ bar: ["home", "circle:c1"], menu: ["drafts"] });

    expect(Option.getOrNull(decodeStoredTabBarLayout(raw))).toEqual({
      bar: ["home", "circle:c1"],
      menu: ["drafts"],
    });
  });

  it("rejects unknown destinations, malformed pins and broken JSON", () => {
    expect(Option.isNone(decodeStoredTabBarLayout('{"bar":["calendar"],"menu":[]}'))).toBe(true);
    expect(Option.isNone(decodeStoredTabBarLayout('{"bar":["team:c1"],"menu":[]}'))).toBe(true);
    expect(Option.isNone(decodeStoredTabBarLayout("{"))).toBe(true);
    expect(Option.isNone(decodeStoredTabBarLayout(null))).toBe(true);
  });
});

describe("sameLayout", () => {
  it("compares bar and menu order", () => {
    expect(sameLayout(DEFAULT_TAB_BAR_LAYOUT, { ...DEFAULT_TAB_BAR_LAYOUT })).toBe(true);
    expect(
      sameLayout(DEFAULT_TAB_BAR_LAYOUT, { ...DEFAULT_TAB_BAR_LAYOUT, bar: ["home", "agents"] }),
    ).toBe(false);
  });
});

describe("editorSlot and entryKind", () => {
  const order: ReadonlyArray<EditorRowId> = [
    "home",
    "inbox",
    EDITOR_SEPARATOR,
    "drafts",
    "circle:c1",
  ];

  it("reports the section and position of a row", () => {
    expect(editorSlot(order, "inbox")).toEqual({ section: "bar", position: 1 });
    expect(editorSlot(order, "circle:c1")).toEqual({ section: "menu", position: 1 });
  });

  it("names destinations by key and pins by kind", () => {
    expect(entryKind("drafts")).toBe("drafts");
    expect(entryKind("agentChat:a1")).toBe("agentChat");
  });
});
