import type {
  CustomEmojiPickerItem,
  CustomEmojiPickerSection,
  CustomEmojiPickerSectionSource,
  Emoji,
  EmojiMartData,
} from "#lib/components/emojiPicker/types.js";
import { describe, expect, it } from "vitest";
import {
  cellKey,
  createCategorySections,
  createPickerRows,
  createSearchSections,
  findCategoryRowIndex,
  firstCustomSectionId,
  getHeaderRowIndexes,
  isEmojiCategory,
  toPickerCategoryId,
} from "#lib/components/emojiPicker/emojiPickerRows.js";

const makeEmoji = (id: string): Emoji => ({
  id,
  name: id,
  keywords: [],
  skins: [{ native: id, unified: id }],
  version: 1,
});

const makeItem = (id: string): CustomEmojiPickerItem => ({
  id,
  name: id,
  aliases: [],
  src: `https://example.com/${id}.png`,
  animated: false,
});

const WORKSPACE_SOURCE: CustomEmojiPickerSectionSource = { kind: "workspace" };

const makeSection = (
  id: string,
  items: ReadonlyArray<CustomEmojiPickerItem>,
  addable = false,
): CustomEmojiPickerSection => ({
  id,
  label: id,
  icon: { kind: "emoji", glyph: "🎨" },
  source: id === "workspace" ? WORKSPACE_SOURCE : { kind: "circle", teamId: `team-${id}` },
  addable,
  items,
});

const emojiData: EmojiMartData = {
  aliases: {},
  categories: [
    { id: "people", emojis: ["wave", "smile"] },
    { id: "nature", emojis: ["tree"] },
  ],
  emojis: {
    smile: makeEmoji("smile"),
    tree: makeEmoji("tree"),
    wave: makeEmoji("wave"),
  },
  sheet: { cols: 1, rows: 1 },
};

describe("emoji picker rows", () => {
  it("uses the same row pipeline for empty search results", () => {
    const rows = createPickerRows(createSearchSections([]), 2);

    expect(rows).toStrictEqual([
      { type: "header", key: "header-search", sectionId: "search", label: "Search Results" },
      { type: "empty", key: "empty-search", sectionId: "search", label: "No results" },
    ]);
  });

  it("builds category rows from sections and exposes header indexes", () => {
    const sections = createCategorySections(
      emojiData,
      [{ kind: "standard", emoji: makeEmoji("recent") }],
      [],
    );
    const rows = createPickerRows(sections, 2);

    expect(rows.map((row) => row.key)).toStrictEqual([
      "header-recent",
      "recent-0",
      "header-people",
      "people-0",
      "header-nature",
      "nature-0",
    ]);
    expect(getHeaderRowIndexes(rows)).toStrictEqual([0, 2, 4]);
    expect(rows[3]).toStrictEqual({
      type: "emoji",
      key: "people-0",
      sectionId: "people",
      cells: [
        { kind: "standard", emoji: makeEmoji("wave") },
        { kind: "standard", emoji: makeEmoji("smile") },
      ],
    });
  });

  it("places custom sections right after Recent in the given order", () => {
    const rows = createPickerRows(
      createCategorySections(
        emojiData,
        [],
        [
          makeSection("design", [makeItem("figma")]),
          makeSection("workspace", [makeItem("shipit")]),
        ],
      ),
      9,
    );

    expect(rows.filter((row) => row.type === "header").map((row) => row.sectionId)).toStrictEqual([
      "recent",
      "custom:design",
      "custom:workspace",
      "people",
      "nature",
    ]);
    expect(rows[1]).toStrictEqual({
      type: "header",
      key: "header-custom:design",
      sectionId: "custom:design",
      label: "design",
      icon: { kind: "emoji", glyph: "🎨" },
    });
    expect(firstCustomSectionId(rows)).toBe("custom:design");
  });

  it("appends an add tile carrying its source to every addable custom section", () => {
    const sections = createCategorySections(
      emojiData,
      [],
      [
        makeSection("design", [makeItem("figma")], true),
        makeSection("workspace", [makeItem("shipit"), makeItem("lgtm")], true),
        makeSection("zebra", [makeItem("stripes")]),
      ],
    );

    expect(sections[1]?.cells.map(cellKey)).toStrictEqual(["custom:figma", "add"]);
    expect(sections[1]?.cells.at(-1)).toStrictEqual({
      kind: "add",
      source: { kind: "circle", teamId: "team-design" },
    });
    expect(sections[2]?.cells.map(cellKey)).toStrictEqual(["custom:shipit", "custom:lgtm", "add"]);
    expect(sections[2]?.cells.at(-1)).toStrictEqual({ kind: "add", source: WORKSPACE_SOURCE });
    expect(sections[3]?.cells.map(cellKey)).toStrictEqual(["custom:stripes"]);
  });

  it("keeps an empty addable section with only its add tile and drops other empty sections", () => {
    const rows = createPickerRows(
      createCategorySections(
        emojiData,
        [],
        [makeSection("workspace", [], true), makeSection("design", [])],
      ),
      9,
    );

    expect(rows.slice(1, 3)).toStrictEqual([
      {
        type: "header",
        key: "header-custom:workspace",
        sectionId: "custom:workspace",
        label: "workspace",
        icon: { kind: "emoji", glyph: "🎨" },
      },
      {
        type: "emoji",
        key: "custom:workspace-0",
        sectionId: "custom:workspace",
        cells: [{ kind: "add", source: WORKSPACE_SOURCE }],
      },
    ]);
    expect(rows[3]).toMatchObject({ type: "header", sectionId: "people" });
  });

  it("emits no custom rows without custom sections", () => {
    const rows = createPickerRows(createCategorySections(emojiData, [], []), 9);

    expect(rows.some((row) => row.sectionId.startsWith("custom:"))).toBe(false);
    expect(firstCustomSectionId(rows)).toBeNull();
  });

  it("maps custom sections to the custom category", () => {
    const rows = createPickerRows(
      createCategorySections(emojiData, [], [makeSection("design", [makeItem("figma")])]),
      9,
    );

    expect(isEmojiCategory("custom:design")).toBe(false);
    expect(toPickerCategoryId("custom:design")).toBe("custom");
    expect(toPickerCategoryId("people")).toBe("people");
    expect(toPickerCategoryId("recent")).toBeNull();
    expect(findCategoryRowIndex(rows, "custom:design")).toBe(1);
  });
});
