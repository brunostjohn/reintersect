import type { Font } from "satori";
import type { OgTextMeasure } from "./types";
import opentype from "@shuding/opentype.js";
import { Array, Number, Option, Order } from "effect";

const MISSING_GLYPH = 0;

const IMAGE_ADVANCE = 1;

const GRAPHEMES = new Intl.Segmenter("en", { granularity: "grapheme" });

const fontBuffer = (data: Font["data"]) =>
  data instanceof ArrayBuffer ? data : new Uint8Array(data).slice().buffer;

const graphemesOf = (text: string) =>
  Array.map(Array.fromIterable(GRAPHEMES.segment(text)), ({ segment }) => segment);

export const graphemeCount = (text: string) => graphemesOf(text).length;

export const ogTextMeasure = (fonts: readonly Font[]): OgTextMeasure => {
  const parsed = Array.map(fonts, ({ data, weight }) => ({
    weight: weight ?? 400,
    font: opentype.parse(fontBuffer(data)),
  }));
  const advances = new Map<string, number>();

  const advance = (grapheme: string, weight: number) => {
    const key = `${weight}:${grapheme}`;
    const cached = advances.get(key);

    if (cached !== undefined) return cached;

    const char = String.fromCodePoint(grapheme.codePointAt(0) ?? 0);
    const width = Option.getOrElse(
      Array.findFirst(
        Array.sort(
          parsed,
          Order.mapInput(Number.Order, (face: (typeof parsed)[number]) =>
            Math.abs(face.weight - weight),
          ),
        ),
        ({ font }) =>
          Option.liftPredicate(
            font.charToGlyph(char),
            (glyph) => glyph.index !== MISSING_GLYPH,
          ).pipe(Option.map((glyph) => (glyph.advanceWidth ?? 0) / font.unitsPerEm)),
      ),
      () => IMAGE_ADVANCE,
    );

    advances.set(key, width);

    return width;
  };

  return (text, weight) =>
    Number.sumAll(Array.map(graphemesOf(text), (grapheme) => advance(grapheme, weight)));
};
