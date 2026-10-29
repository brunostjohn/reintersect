import { shortcodeToEmoji, emojis as upstreamEmojis } from "@tiptap/extension-emoji";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  emojiNodeCharacter,
  emojiNodePresentation,
  emojiVersionSample,
  isStandardEmojiShortcode,
  splitTextByEmoji,
  standardEmojiCharacter,
  standardEmojiName,
  standardEmojiPresentation,
} from "./emoji";
import { Emoji } from "./emojiExtension";
import {
  STANDARD_EMOJI_FALLBACK_IMAGE_BASE,
  StandardEmojiCatalog,
} from "./standardEmojis.generated";

const { emojis } = Emoji.configure().storage;
const withoutVariationSelectors = (character: string | undefined) =>
  character?.replaceAll("\uFE0F", "");
const fallbackImageCharacter = (fallbackImage: string) =>
  String.fromCodePoint(
    ...fallbackImage.split("-").map((codePoint) => Number.parseInt(codePoint, 16)),
  );

describe("StandardEmojiCatalog", () => {
  it("matches the upstream Tiptap emoji set in order", () => {
    expect(
      StandardEmojiCatalog.map(([name, character, shortcodes, version, fallbackImage]) => [
        name,
        withoutVariationSelectors(character),
        shortcodes,
        version,
        fallbackImage,
      ]),
    ).toEqual(
      upstreamEmojis.map(({ name, emoji, shortcodes, version, fallbackImage }) => [
        name,
        withoutVariationSelectors(emoji),
        shortcodes,
        version,
        fallbackImage === undefined
          ? null
          : fallbackImage.slice(STANDARD_EMOJI_FALLBACK_IMAGE_BASE.length, -".png".length),
      ]),
    );
  });

  it("renders every emoji with an image as the fully-qualified sequence the image shows", () => {
    const withImages = StandardEmojiCatalog.flatMap(([, character, , , fallbackImage]) =>
      fallbackImage === null ? [] : [[character, fallbackImageCharacter(fallbackImage)]],
    );

    expect(withImages.map(([character]) => character)).toEqual(
      withImages.map(([, expected]) => expected),
    );
  });

  it.each([
    ["bangbang", "\u203C\uFE0F"],
    ["heart", "\u2764\uFE0F"],
    ["tm", "\u2122\uFE0F"],
    ["heart_on_fire", "\u2764\uFE0F\u200D\u{1F525}"],
    ["male_detective", "\u{1F575}\uFE0F\u200D\u2642\uFE0F"],
    ["grinning", "\u{1F600}"],
  ])("presents %s as an emoji", (name, character) => {
    expect(emojiNodeCharacter(name)).toEqual(Option.some(character));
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

describe("standardEmojiPresentation", () => {
  it.each([
    ["\u2764", "\u2764\uFE0F"],
    ["\u2764\uFE0F", "\u2764\uFE0F"],
    ["\u203C", "\u203C\uFE0F"],
    ["\u2764\u200D\u{1F525}", "\u2764\uFE0F\u200D\u{1F525}"],
    ["\u{1F600}", "\u{1F600}"],
  ])("presents %s as %s", (character, presented) => {
    expect(standardEmojiPresentation(character)).toEqual(Option.some(presented));
  });

  it("has no presentation for a sequence outside the catalog", () => {
    expect(standardEmojiPresentation("\u{1F44D}\u{1F3FD}")).toEqual(Option.none());
  });
});

describe("splitTextByEmoji", () => {
  it("turns emoji presentation sequences into emoji, including neighbours", () => {
    expect(splitTextByEmoji("FOUNDER MODE \u203C\uFE0F\u2764\uFE0F\u{1F600}")).toEqual([
      { kind: "text", text: "FOUNDER MODE " },
      { kind: "emoji", name: "bangbang" },
      { kind: "emoji", name: "heart" },
      { kind: "emoji", name: "grinning" },
    ]);
  });

  it.each(["FOUNDER MODE \u203C", "Reintersect\u2122", "\u00A9 2026"])(
    "keeps the text presentation character in %s as text",
    (text) => {
      expect(splitTextByEmoji(text)).toEqual([{ kind: "text", text }]);
    },
  );

  it("leaves part of a sequence outside the catalog as text", () => {
    expect(splitTextByEmoji("\u{1F600}\u200D\u{1F600}")).toEqual([
      { kind: "text", text: "\u{1F600}\u200D\u{1F600}" },
    ]);
  });
});
