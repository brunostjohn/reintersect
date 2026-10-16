import type { BlockUiDocument, BlockUiNode } from "#isomorphic/blockUi/index.ts";
import { describe, expect, it } from "vitest";
import {
  ACTION_BUTTON_TYPES,
  childAttrs,
  hasBlockUiContent,
  hasButtonType,
  isSingleChildRow,
  menuEntries,
  STATIC_BUTTON_TYPES,
  sectionStatesOf,
  tabEntries,
  tabsKeysOf,
} from "./structure.ts";

const node = (
  type: string,
  attrs?: BlockUiNode["attrs"],
  content?: ReadonlyArray<BlockUiNode>,
): BlockUiNode => ({ type, attrs, content });

const item = (label: string) =>
  node("uiMenuItem", { itemType: "copy", label, copy: label.toLowerCase() });

const separator = () => node("uiMenuSeparator");

const tabs = () =>
  node("uiTabs", undefined, [
    node("uiTab", { label: "Checks" }, [node("uiText")]),
    node("uiTab", { label: "" }, [node("uiText")]),
    node("uiTab", { label: "Files" }, [node("uiText")]),
  ]);

const document = (content: ReadonlyArray<BlockUiNode>): BlockUiDocument => ({
  type: "uiBlock",
  attrs: { catalog: 1, summary: "" },
  content,
});

describe("hasBlockUiContent", () => {
  it("needs at least one supported node", () => {
    expect(hasBlockUiContent(document([node("uiUnsupported")]))).toBe(false);
    expect(hasBlockUiContent(document([node("uiUnsupported"), node("uiText")]))).toBe(true);
  });
});

describe("sectionStatesOf", () => {
  it("opens every handled section unless it starts collapsed", () => {
    expect([
      ...sectionStatesOf([
        node("uiSection", { handle: "s:history", collapsed: true }),
        node("uiStack", undefined, [node("uiSection", { handle: "s:checks", title: "Checks" })]),
        node("uiSection", { title: "No handle" }),
      ]),
    ]).toStrictEqual([
      ["s:history", false],
      ["s:checks", true],
    ]);
  });
});

describe("tabsKeysOf", () => {
  it("keys every nested tab group by its place under the root and scope", () => {
    const first = tabs();
    const second = tabs();
    const root = node("uiBlock", undefined, [first, node("uiSection", undefined, [second])]);

    expect(tabsKeysOf(root, "block").get(first)).toBe("tabs:block:0");
    expect(tabsKeysOf(root, "block").get(second)).toBe("tabs:block:1");
    expect([...tabsKeysOf(root, "slot_2").values()]).toStrictEqual([
      "tabs:slot_2:0",
      "tabs:slot_2:1",
    ]);
  });
});

describe("tabEntries", () => {
  it("keeps each decodable tab with its panel and original index as the key", () => {
    const group = tabs();

    expect(tabEntries(group).map(({ key, tab, panel }) => [key, tab.label, panel])).toStrictEqual([
      ["0", "Checks", group.content?.[0]],
      ["2", "Files", group.content?.[2]],
    ]);
  });
});

describe("hasButtonType", () => {
  it("finds link, copy, action and submit buttons among a group's children", () => {
    const actions = node("uiActions", undefined, [
      node("uiButton", { buttonType: "copy" }),
      node("uiButton", { buttonType: "toggle" }),
    ]);

    expect(hasButtonType(actions, STATIC_BUTTON_TYPES)).toBe(true);
    expect(hasButtonType(actions, ACTION_BUTTON_TYPES)).toBe(false);
    expect(childAttrs(actions)).toStrictEqual([{ buttonType: "copy" }, { buttonType: "toggle" }]);
  });
});

describe("isSingleChildRow", () => {
  it("unwraps a row with one child and keeps rows with more", () => {
    expect(isSingleChildRow(node("uiRow", undefined, [node("uiText")]))).toBe(true);
    expect(isSingleChildRow(node("uiRow", undefined, [node("uiText"), node("uiButton")]))).toBe(
      false,
    );
    expect(isSingleChildRow(node("uiRow"))).toBe(false);
  });
});

describe("menuEntries", () => {
  it("drops leading, trailing and repeated separators and undecodable items", () => {
    const menu = node("uiMenu", { label: "More" }, [
      separator(),
      item("Copy id"),
      separator(),
      separator(),
      node("uiMenuItem", { itemType: "copy" }),
      item("Copy url"),
      separator(),
    ]);

    expect(
      menuEntries(menu).map(({ key, item: entry }) => [key, entry?.label ?? "separator"]),
    ).toStrictEqual([
      [1, "Copy id"],
      [2, "separator"],
      [5, "Copy url"],
    ]);
  });

  it("returns nothing for a menu of separators", () => {
    expect(menuEntries(node("uiMenu", { label: "More" }, [separator(), separator()]))).toEqual([]);
  });
});
