import type { CustomEmojiPickerItem } from "#lib/components/emojiPicker/types.js";
import { describe, expect, it } from "vitest";
import {
  createCustomEmojiFuse,
  getStandardEmojiShortcode,
  searchCustomEmoji,
} from "#lib/components/emojiPicker/emojiSearch.js";

const makeItem = (name: string, aliases: ReadonlyArray<string> = []): CustomEmojiPickerItem => ({
  id: `emoji_${name}`,
  name,
  aliases,
  src: `https://example.com/${name}.png`,
  animated: false,
});

const fuse = createCustomEmojiFuse([
  makeItem("partyparrot"),
  makeItem("shipit", ["sail", "sailboat"]),
  makeItem("lgtm"),
]);

describe("standard emoji shortcodes", () => {
  it("uses the picker's canonical shortcode for standard and skin-tone emoji", () => {
    expect(getStandardEmojiShortcode("😇")).toBe("innocent");
    expect(getStandardEmojiShortcode("👍🏽")).toBe("+1");
    expect(getStandardEmojiShortcode("custom:emoji-1")).toBeUndefined();
  });
});

describe("custom emoji search", () => {
  it("matches a name by prefix", () => {
    expect(searchCustomEmoji(fuse, "ship").map((item) => item.name)).toStrictEqual(["shipit"]);
  });

  it("matches a name with a typo", () => {
    expect(searchCustomEmoji(fuse, "partyparot").map((item) => item.name)).toStrictEqual([
      "partyparrot",
    ]);
  });

  it("matches an alias and returns the emoji once", () => {
    expect(searchCustomEmoji(fuse, "sail").map((item) => item.name)).toStrictEqual(["shipit"]);
  });

  it("returns nothing when no name is close", () => {
    expect(searchCustomEmoji(fuse, "xyz")).toStrictEqual([]);
  });
});
