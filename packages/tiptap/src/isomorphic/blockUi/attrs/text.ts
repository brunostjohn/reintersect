import { Array, Option, Schema } from "effect";

const INVISIBLE = /[\p{Default_Ignorable_Code_Point}\p{White_Space}\p{Cc}\p{Cf}⠀]/gu;
const LABEL_IGNORABLE = /[\p{Default_Ignorable_Code_Point}\p{Cf}⠀]/gu;
const ONLY_MARKS = /^\p{M}*$/u;
const WHITESPACE_RUN = /\s+/gu;

const GRAPHEME_SEGMENTER = Option.map(
  Option.fromNullable(globalThis.Intl?.Segmenter),
  (Segmenter) => new Segmenter(undefined, { granularity: "grapheme" }),
);

export const graphemeLength = (text: string) =>
  Option.match(GRAPHEME_SEGMENTER, {
    onNone: () => Array.fromIterable(text).length,
    onSome: (segmenter) => Array.fromIterable(segmenter.segment(text)).length,
  });

export const visibleText = (text: string) => text.replace(INVISIBLE, "");

export const hasVisibleText = (text: string) => !ONLY_MARKS.test(visibleText(text));

export const normalizedLabel = (text: string) =>
  text
    .normalize("NFKC")
    .replace(LABEL_IGNORABLE, "")
    .replace(WHITESPACE_RUN, " ")
    .trim()
    .toLocaleLowerCase("en-US");

export const VisibleLabelSchema = (maxGraphemes: number) =>
  Schema.String.pipe(
    Schema.filter((text) => hasVisibleText(text) || "Labels need visible text"),
    Schema.filter(
      (text) =>
        graphemeLength(text) <= maxGraphemes || `Keep this to ${maxGraphemes} characters or fewer`,
    ),
  );
