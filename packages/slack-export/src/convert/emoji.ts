import type { EmojiMartData } from "@emoji-mart/data";
import emojiMartData from "@emoji-mart/data/sets/15/native.json";
import { Array, HashMap, Option, pipe } from "effect";
import { parseShortcode } from "#emojiNames";

const EMOJI_DATA: EmojiMartData = emojiMartData;

const SLACK_ONLY_ALIASES = { simple_smile: "slightly_smiling_face" };

const EMOJIS = HashMap.fromIterable(Object.entries(EMOJI_DATA.emojis));

const ALIASES = HashMap.fromIterable([
  ...Object.entries(EMOJI_DATA.aliases),
  ...Object.entries(SLACK_ONLY_ALIASES),
]);

export const shortcodeToUnicode = (shortcode: string, skinTone?: number) => {
  const parsed = parseShortcode(shortcode);
  const tone = Option.orElse(Option.fromNullable(skinTone), () => parsed.skinTone);

  return pipe(
    HashMap.get(EMOJIS, parsed.name),
    Option.orElse(() =>
      Option.flatMap(HashMap.get(ALIASES, parsed.name), (id) => HashMap.get(EMOJIS, id)),
    ),
    Option.flatMap((emoji) =>
      pipe(
        tone,
        Option.flatMap((value) => Array.get(emoji.skins, value - 1)),
        Option.orElse(() => Array.head(emoji.skins)),
      ),
    ),
    Option.map((skin) => skin.native),
  );
};

const VARIATION_SELECTOR = /\uFE0F/g;

const withoutVariationSelector = (emoji: string) => emoji.replace(VARIATION_SELECTOR, "");

const skinShortcode = (id: string, skinIndex: number) =>
  skinIndex === 0 ? id : `${id}::skin-tone-${skinIndex + 1}`;

const SHORTCODES = HashMap.fromIterable(
  Array.flatMap(Object.entries(EMOJI_DATA.emojis), ([id, emoji]) =>
    Array.map(
      emoji.skins,
      (skin, skinIndex) =>
        [withoutVariationSelector(skin.native), skinShortcode(id, skinIndex)] as const,
    ),
  ),
);

export const unicodeToShortcode = (emoji: string) =>
  HashMap.get(SHORTCODES, withoutVariationSelector(emoji));
