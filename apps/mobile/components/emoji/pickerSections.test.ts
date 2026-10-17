/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { Emoji, EmojiMartData } from "@/lib/emoji/types";
import type { CustomEmojiItem, CustomEmojiSection, PickerCell } from "./types";
import { browseSections, categoryEntries, recentCells, searchSections } from "./pickerSections";

const emoji = (id: string, native: string): Emoji => ({
  id,
  name: id,
  keywords: [],
  skins: [{ unified: id, native }],
  version: 1,
});

const data: EmojiMartData = {
  categories: [
    { id: "people", emojis: ["grin", "wave"] },
    { id: "nature", emojis: ["dog", "missing"] },
  ],
  emojis: {
    grin: emoji("grin", "😀"),
    wave: emoji("wave", "👋"),
    dog: emoji("dog", "🐶"),
  },
  aliases: {},
  sheet: { cols: 1, rows: 1 },
};

const custom = (id: string, teamId: string | null = null): CustomEmojiItem => ({
  id,
  name: id,
  aliases: [],
  teamId,
  uri: `${id}.png`,
});

const workspaceSection: CustomEmojiSection = {
  id: "workspace",
  label: "Acme",
  icon: { kind: "logo", id: "org", name: "Acme", uri: undefined },
  source: { kind: "workspace" },
  items: [custom("party")],
};

const cellIds = (cells: ReadonlyArray<PickerCell>) =>
  cells.map((cell) => {
    if (cell.kind === "standard") return cell.emoji.id;
    if (cell.kind === "custom") return `custom:${cell.item.id}`;
    return "add";
  });

describe("recentCells", () => {
  it("resolves unicode and custom reaction keys and drops custom emoji no longer offered", () => {
    const cells = recentCells({
      recents: ["👋", "custom:party", "custom:deleted", "🐶"],
      data,
      custom: [custom("party")],
    });

    expect(cellIds(cells)).toEqual(["wave", "custom:party", "dog"]);
  });

  it("falls back to the first emoji when nothing recent resolves", () => {
    expect(cellIds(recentCells({ recents: ["custom:deleted"], data, custom: [] }))).toEqual([
      "grin",
      "wave",
      "dog",
    ]);
  });
});

describe("browseSections", () => {
  it("orders recent, then custom sections with an add cell last, then the standard categories", () => {
    const sections = browseSections({
      data,
      recents: [],
      custom: [workspaceSection],
      addable: true,
    });

    expect(sections.map((section) => [section.key, section.categoryId])).toEqual([
      ["recent", "recent"],
      ["custom:workspace", "custom"],
      ["people", "people"],
      ["nature", "nature"],
    ]);
    expect(cellIds(sections[1]?.cells ?? [])).toEqual(["custom:party", "add"]);
    expect(cellIds(sections[3]?.cells ?? [])).toEqual(["dog"]);
  });

  it("drops an empty custom section when adding is unavailable", () => {
    const sections = browseSections({
      data,
      recents: [],
      custom: [{ ...workspaceSection, items: [] }],
      addable: false,
    });

    expect(sections.map((section) => section.key)).toEqual(["recent", "people", "nature"]);
  });

  it("gives the category bar one custom entry however many custom sections exist", () => {
    const sections = browseSections({
      data,
      recents: [],
      custom: [workspaceSection, { ...workspaceSection, id: "circle:design" }],
      addable: true,
    });

    expect(categoryEntries(sections).map((entry) => entry.categoryId)).toEqual([
      "recent",
      "custom",
      "people",
      "nature",
    ]);
  });
});

describe("searchSections", () => {
  it("lists custom matches before unicode matches", () => {
    const [section] = searchSections({
      custom: [custom("party")],
      standard: [emoji("grin", "😀")],
    });

    expect(cellIds(section?.cells ?? [])).toEqual(["custom:party", "grin"]);
    expect(section?.emptyLabel).toBeUndefined();
  });

  it("labels an empty search", () => {
    const [section] = searchSections({ custom: [], standard: [] });

    expect(section?.cells).toEqual([]);
    expect(section?.emptyLabel).toEqual(expect.any(String));
  });
});
