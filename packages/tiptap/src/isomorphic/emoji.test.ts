// @vitest-environment jsdom
import { generateHTML } from "@tiptap/html";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  Emoji,
  isStandardEmojiShortcode,
  standardEmojiCharacter,
  standardEmojiName,
} from "./emoji";
import { getBaseExtensions } from "./extensions";

const emojiDoc = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text: "hey " },
        { type: "emoji", attrs: { name: "smile" } },
      ],
    },
  ],
};

describe("Emoji storage memoization", () => {
  it("reuses one computed storage across reads of the same emoji set", () => {
    const first = Emoji.configure();
    const second = Emoji.configure();

    expect(first.storage.isSupported).toBe(second.storage.isSupported);
    expect(first.storage.isSupported).toBe(first.storage.isSupported);
  });

  it("still exposes the full emoji set", () => {
    const { storage } = Emoji.configure();

    expect(Array.isArray(storage.emojis)).toBe(true);
    expect(storage.emojis.length).toBeGreaterThan(1000);
    expect(typeof storage.isSupported).toBe("function");
  });

  it("computes separate storage for a custom emoji set", () => {
    const custom = [
      { name: "custom", shortcodes: ["custom"], tags: [], group: "", emoticons: [], version: 1 },
    ];
    const configured = Emoji.configure({ emojis: custom });

    expect(configured.storage.emojis).toBe(custom);
    expect(configured.storage.isSupported).not.toBe(Emoji.configure().storage.isSupported);
  });

  it("renders an emoji node through the base extensions", () => {
    const html = generateHTML(emojiDoc, getBaseExtensions({ type: "posts" }));

    expect(html).toContain('data-type="emoji"');
  });
});

describe("isStandardEmojiShortcode", () => {
  it.each(["smile", "SMILE", "star-struck", "star_struck"])("reserves %s", (name) => {
    expect(isStandardEmojiShortcode(name)).toBe(true);
  });

  it.each(["partyparrot", "shipit"])("leaves %s free for custom emoji", (name) => {
    expect(isStandardEmojiShortcode(name)).toBe(false);
  });
});

describe("standardEmojiName", () => {
  it.each([
    ["tada", "tada"],
    ["party_popper", "tada"],
    ["THUMBSUP", "+1"],
    ["+1", "+1"],
    ["star-struck", "star_struck"],
  ])("resolves %s to the node name %s", (shortcode, name) => {
    expect(standardEmojiName(shortcode)).toEqual(Option.some(name));
  });

  it.each(["partyparrot", "shipit"])("has no node name for %s", (shortcode) => {
    expect(standardEmojiName(shortcode)).toEqual(Option.none());
  });
});

describe("standardEmojiCharacter", () => {
  it.each([
    ["+1", "👍"],
    ["thumbsup", "👍"],
    ["smile", "😄"],
    ["star-struck", "🤩"],
    ["STAR_STRUCK", "🤩"],
  ])("resolves %s to %s", (name, character) => {
    expect(standardEmojiCharacter(name)).toEqual(Option.some(character));
  });

  it.each(["partyparrot", "shipit"])("has no character for %s", (name) => {
    expect(standardEmojiCharacter(name)).toEqual(Option.none());
  });

  it.each(["smile", "Smile", "star-struck", "thumbsup", "partyparrot", "ship_it"])(
    "agrees with isStandardEmojiShortcode for %s",
    (name) => {
      expect(Option.isSome(standardEmojiCharacter(name))).toBe(isStandardEmojiShortcode(name));
    },
  );
});
