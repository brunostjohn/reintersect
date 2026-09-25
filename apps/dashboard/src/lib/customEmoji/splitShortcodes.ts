import { CUSTOM_EMOJI_SHORTCODE_PATTERN } from "@reintersect/effect/schema";
import { Array, Option } from "effect";

type ShortcodeSegment =
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "shortcode"; readonly name: string };

const SHORTCODE_TOKENS = new RegExp(CUSTOM_EMOJI_SHORTCODE_PATTERN.source, "g");

export const splitShortcodes = (text: string) =>
  Array.filterMap(text.split(SHORTCODE_TOKENS), (part, index) => {
    if (index % 2 === 1) return Option.some<ShortcodeSegment>({ kind: "shortcode", name: part });
    if (part === "") return Option.none();

    return Option.some<ShortcodeSegment>({ kind: "text", text: part });
  });
