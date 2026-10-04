import { emojis, shortcodeToEmoji } from "@tiptap/extension-emoji";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  emojiNodeCharacter,
  emojiNodePresentation,
  emojiVersionSample,
  isStandardEmojiShortcode,
  standardEmojiCharacter,
  standardEmojiName,
} from "./emoji";
import {
  STANDARD_EMOJI_FALLBACK_IMAGE_BASE,
  StandardEmojiCatalog,
} from "./standardEmojis.generated";

describe("StandardEmojiCatalog", () => {
  it("matches the configured Tiptap emoji set in order", () => {
    expect(StandardEmojiCatalog).toEqual(
      emojis.map(({ name, emoji, shortcodes, version, fallbackImage }) => [
        name,
        emoji,
        shortcodes,
        version,
        fallbackImage === undefined
          ? null
          : fallbackImage.slice(STANDARD_EMOJI_FALLBACK_IMAGE_BASE.length, -".png".length),
      ]),
    );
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

describe("emojiNodeCharacter", () => {
  it("resolves every catalog name and shortcode like the Tiptap emoji node", () => {
    const keys = emojis.flatMap(({ name, shortcodes }) => [name, ...shortcodes]);

    expect(keys.map((key) => Option.getOrUndefined(emojiNodeCharacter(key)))).toEqual(
      keys.map((key) => shortcodeToEmoji(key, emojis)?.emoji),
    );
  });

  it("presents every catalog name and shortcode like the Tiptap emoji node", () => {
    const keys = emojis.flatMap(({ name, shortcodes }) => [name, ...shortcodes]);
    const expected = keys.map((key) => {
      const item = shortcodeToEmoji(key, emojis);

      return (
        item && {
          name: item.name,
          character: item.emoji,
          version: item.version,
          fallbackImage: item.fallbackImage,
        }
      );
    });

    expect(keys.map((key) => Option.getOrUndefined(emojiNodePresentation(key)))).toEqual(expected);
  });

  it.each([["SMILE"], ["star-struck"], ["partyparrot"], [null], [42]])(
    "has no character for %s",
    (name) => {
      expect(emojiNodeCharacter(name)).toEqual(Option.none());
    },
  );
});

describe("emojiVersionSample", () => {
  it("probes each version with the first emoji the Tiptap extension would", () => {
    const versions = [
      ...new Set(emojis.flatMap(({ version }) => Option.toArray(Option.fromNullable(version)))),
    ];

    expect(versions.map((version) => Option.getOrUndefined(emojiVersionSample(version)))).toEqual(
      versions.map(
        (version) => emojis.find((item) => item.version === version && item.emoji)?.emoji,
      ),
    );
  });

  it("has no sample for a version outside the catalog", () => {
    expect(emojiVersionSample(99)).toEqual(Option.none());
  });
});
