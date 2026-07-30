import type { Emoji, EmojiMartData } from "#lib/components/emojiPicker/types.js";
import { describe, expect, it } from "vitest";
import {
  createCategorySections,
  createPickerRows,
  createSearchSections,
  getHeaderRowIndexes,
} from "#lib/components/emojiPicker/emojiPickerRows.js";

const makeEmoji = (id: string): Emoji => ({
  id,
  name: id,
  keywords: [],
  skins: [{ native: id, unified: id }],
  version: 1,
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
    const sections = createCategorySections(emojiData, [makeEmoji("recent")]);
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
  });
});
