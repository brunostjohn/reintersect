/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { BookmarkMenuRow } from "./circleBookmarkItems";
import { m } from "@reintersect/copy/messages";
import { bookmarkLinkCount, bookmarkMenuItems } from "./circleBookmarkItems";

const link = (id: string, fields: Partial<BookmarkMenuRow> = {}): BookmarkMenuRow => ({
  id,
  kind: "link",
  name: `Link ${id}`,
  emoji: null,
  parentId: null,
  ...fields,
});

const folder = (id: string, fields: Partial<BookmarkMenuRow> = {}): BookmarkMenuRow => ({
  ...link(id, fields),
  kind: "folder",
  name: fields.name ?? `Folder ${id}`,
});

const menu = (rows: ReadonlyArray<BookmarkMenuRow>, canManage = false, atLimit = false) =>
  bookmarkMenuItems({ rows, canManage, atLimit, onOpen: jest.fn(), onAdd: jest.fn() });

describe("bookmarkLinkCount", () => {
  it("counts links and not folders", () => {
    expect(bookmarkLinkCount([link("a"), folder("f"), link("b", { parentId: "f" })])).toBe(2);
  });
});

describe("bookmarkMenuItems", () => {
  it("says there are no bookmarks when the circle has none", () => {
    expect(menu([])).toEqual([{ label: m.circle_about_bookmarks_empty(), disabled: true }]);
  });

  it("nests a folder's links and disables empty folders", () => {
    const items = menu([
      folder("f", { name: "Docs" }),
      link("a", { parentId: "f", name: "Spec" }),
      folder("g", { name: "Empty" }),
      link("b", { name: "Board" }),
    ]);

    expect(items).toEqual([
      { label: "Docs", submenu: [expect.objectContaining({ label: "Spec" })] },
      { label: "Empty", disabled: true },
      expect.objectContaining({ label: "Board" }),
    ]);
  });

  it("prefixes plain emoji and leaves custom emoji out of the label", () => {
    const items = menu([
      link("a", { name: "Roadmap", emoji: "🗺️" }),
      link("b", { name: "Wiki", emoji: "custom:emoji-1" }),
    ]);

    expect(items.map(({ label }) => label)).toEqual(["🗺️  Roadmap", "Wiki"]);
  });

  it("opens the pressed link", () => {
    const onOpen = jest.fn();
    const row = link("a");
    const [item] = bookmarkMenuItems({
      rows: [row],
      canManage: false,
      atLimit: false,
      onOpen,
      onAdd: jest.fn(),
    });

    item?.onPress?.();

    expect(onOpen).toHaveBeenCalledWith(row);
  });

  it("offers Add bookmark to managers, disabled at the limit", () => {
    expect(menu([link("a")], true, true).at(-1)).toEqual({
      inline: true,
      label: "",
      submenu: [expect.objectContaining({ label: m.circles_bookmarks_add(), disabled: true })],
    });
    expect(menu([link("a")], false)).toHaveLength(1);
  });
});
