import type { EmojiColourMap } from "@reintersect/effect/emojiColours";
import EMOJI_COLOUR_MAPS from "@reintersect/effect/emojiColours/emojiMaps.json";
import { Option, Record } from "effect";

const COLOUR_MAPS: Record.ReadonlyRecord<string, EmojiColourMap> = EMOJI_COLOUR_MAPS;

export const emojiColourMapOf = (emoji: string) =>
  Option.getOrUndefined(Record.get(COLOUR_MAPS, emoji));
