import type { AppleEmojiFont } from "./types";
import { Array, Option } from "effect";
import {
  AppleEmojiFontError,
  bitmapGlyphImage,
  readBitmapStrike,
  readGlyphNames,
  readSfntTables,
} from "$lib/server/fonts/appleEmojiFont";

export const OG_EMOJI_MIN_PPEM = 60;

const SKIN_TONE_FIRST = 0x1_f3_fb;

const SKIN_TONE_LAST = 0x1_f3_ff;

const NAME_SEPARATOR = "_";

const IGNORED_CODE_POINTS = new Set([0x20_0d, 0xfe_0e, 0xfe_0f]);

const glyphToken = (codePoint: number) =>
  `u${codePoint.toString(16).toUpperCase().padStart(4, "0")}`;

const isSkinTone = (codePoint: number) =>
  codePoint >= SKIN_TONE_FIRST && codePoint <= SKIN_TONE_LAST;

const glyphName = (codePoints: readonly number[]) =>
  Array.map(codePoints, glyphToken).join(NAME_SEPARATOR);

export const appleEmojiGlyphNames = (grapheme: string) => {
  const codePoints = Array.filter(
    Array.map(Array.fromIterable(grapheme), (character) => character.codePointAt(0) ?? 0),
    (codePoint) => !IGNORED_CODE_POINTS.has(codePoint),
  );
  const [base, tones] = Array.partition(codePoints, isSkinTone);
  const name = glyphName(base);
  const toneSuffix = Array.map(tones, (tone) => tone - SKIN_TONE_FIRST + 1).join("");
  const toned = tones.length > 0 ? [`${name}.${toneSuffix}`] : [name, `${name}.0`];

  return Array.dedupe([...(base.length > 0 ? toned : []), glyphName(codePoints)]);
};

const requiredTable = (tables: ReadonlyMap<string, Uint8Array>, tag: string) =>
  Option.getOrThrowWith(
    Option.fromNullable(tables.get(tag)),
    () => new AppleEmojiFontError({ table: tag, problem: "missing" }),
  );

export const openAppleEmojiFont = (
  bytes: Uint8Array,
  minPpem = OG_EMOJI_MIN_PPEM,
): AppleEmojiFont => {
  const tables = readSfntTables(bytes);
  const post = requiredTable(tables, "post");
  const cblc = requiredTable(tables, "CBLC");
  const cbdt = requiredTable(tables, "CBDT");
  const glyphByName = new Map(
    Array.filterMap(readGlyphNames(post), (name, glyph) =>
      name === "" ? Option.none() : Option.some([name, glyph] as const),
    ),
  );
  const strike = readBitmapStrike(cblc, cbdt, minPpem);
  const imageByGlyph = new Map(
    Array.flatMap(strike.ranges, ({ firstGlyph, imageFormat, records }) =>
      Array.filterMap(records, (record, index) =>
        Option.map(
          bitmapGlyphImage(record, imageFormat),
          (image) => [firstGlyph + index, image] as const,
        ),
      ),
    ),
  );

  return {
    ppem: strike.ppem,
    image: (grapheme) =>
      Array.findFirst(appleEmojiGlyphNames(grapheme), (name) =>
        Option.flatMap(Option.fromNullable(glyphByName.get(name)), (glyph) =>
          Option.fromNullable(imageByGlyph.get(glyph)),
        ),
      ),
  };
};
