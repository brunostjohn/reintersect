import type {
  CustomEmojiPickerItem,
  Emoji,
  EmojiMartData,
} from "#lib/components/emojiPicker/types.js";
import { Array } from "effect";
import { beforeEach, describe, expect, it } from "vitest";
import {
  getRecentEmoji,
  resolveRecentEmoji,
  saveRecentEmoji,
} from "#lib/components/emojiPicker/recentEmoji.js";

const STORAGE_KEY = "reintersect::recentEmoji:v2";

const makeEmoji = (id: string): Emoji => ({
  id,
  name: id,
  keywords: [],
  skins: [{ native: id, unified: id }],
  version: 1,
});

const emojiData: EmojiMartData = {
  aliases: {},
  categories: [{ id: "people", emojis: ["smile"] }],
  emojis: { smile: makeEmoji("smile") },
  sheet: { cols: 1, rows: 1 },
};

const partyParrot: CustomEmojiPickerItem = {
  id: "emoji_parrot",
  name: "partyparrot",
  aliases: [],
  src: "https://example.com/parrot.png",
  animated: true,
};

describe("recent emoji", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("returns null when nothing is stored", () => {
    expect(getRecentEmoji()).toBeNull();
  });

  it("stores the newest entry first and removes the legacy key", () => {
    localStorage.setItem("reintersect::recentEmoji", JSON.stringify([makeEmoji("smile")]));

    saveRecentEmoji({ kind: "standard", id: "smile" });
    saveRecentEmoji({ kind: "custom", id: "emoji_parrot" });

    expect(getRecentEmoji()).toStrictEqual([
      { kind: "custom", id: "emoji_parrot" },
      { kind: "standard", id: "smile" },
    ]);
    expect(localStorage.getItem("reintersect::recentEmoji")).toBeNull();
  });

  it("dedupes by kind and id", () => {
    saveRecentEmoji({ kind: "standard", id: "smile" });
    saveRecentEmoji({ kind: "custom", id: "smile" });
    saveRecentEmoji({ kind: "standard", id: "smile" });

    expect(getRecentEmoji()).toStrictEqual([
      { kind: "standard", id: "smile" },
      { kind: "custom", id: "smile" },
    ]);
  });

  it("caps the list at ten entries", () => {
    for (const index of Array.range(0, 11)) {
      saveRecentEmoji({ kind: "standard", id: `emoji-${index}` });
    }

    const recent = getRecentEmoji() ?? [];

    expect(recent).toHaveLength(10);
    expect(recent[0]).toStrictEqual({ kind: "standard", id: "emoji-11" });
    expect(recent[9]).toStrictEqual({ kind: "standard", id: "emoji-2" });
  });

  it("returns null for corrupt storage", () => {
    localStorage.setItem(STORAGE_KEY, "{not json");
    expect(getRecentEmoji()).toBeNull();

    localStorage.setItem(STORAGE_KEY, JSON.stringify([{ kind: "sticker", id: "smile" }]));
    expect(getRecentEmoji()).toBeNull();
  });

  it("resolves entries to cells and drops ones that are no longer offered", () => {
    const cells = resolveRecentEmoji(
      [
        { kind: "custom", id: "emoji_parrot" },
        { kind: "standard", id: "missing" },
        { kind: "standard", id: "toString" },
        { kind: "custom", id: "emoji_deleted" },
        { kind: "standard", id: "smile" },
      ],
      { standard: emojiData, custom: new Map([[partyParrot.id, partyParrot]]) },
    );

    expect(cells).toStrictEqual([
      { kind: "custom", item: partyParrot },
      { kind: "standard", emoji: makeEmoji("smile") },
    ]);
  });
});
