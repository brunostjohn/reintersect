import type { TextRange } from "./textAnchor";
import { Array, Option } from "effect";

const WORD_CHARACTER = /^[\p{L}\p{N}\p{M}_]$/u;
const LETTER = /^\p{L}$/u;
const APOSTROPHE = /^['’]$/u;
const WHITESPACE = /^\s$/u;
const WORD_TOKEN = /[\p{L}\p{N}\p{M}_]+(?:['’]\p{L}+)*/gu;

const NEARLY_SAME_MAX_EDGE_WORDS = 1;
const NEARLY_SAME_MIN_OVERLAP_RATIO = 0.8;

interface SnapToWordBoundariesOptions extends TextRange {
  readonly text: string;
}

interface IsNearlySameRangeOptions {
  readonly text: string;
  readonly left: TextRange;
  readonly right: TextRange;
}

const isWordAt = (text: string, index: number) => {
  const character = text.charAt(index);

  if (WORD_CHARACTER.test(character)) return true;
  if (!APOSTROPHE.test(character)) return false;

  return LETTER.test(text.charAt(index - 1)) && LETTER.test(text.charAt(index + 1));
};

const isWhitespaceAt = (text: string, index: number) => WHITESPACE.test(text.charAt(index));

interface WordText {
  readonly text: string;
  readonly segments: Option.Option<Intl.Segments>;
}

const segmentWords = Option.liftThrowable((text: string) =>
  new Intl.Segmenter(undefined, { granularity: "word" }).segment(text),
);

const wordSegmentAt = ({ segments }: WordText, index: number) =>
  Option.flatMap(segments, (all) => Option.fromNullable(all.containing(index))).pipe(
    Option.filter(({ isWordLike }) => isWordLike === true),
  );

const walkStart = (text: string, start: number): number =>
  start > 0 && isWordAt(text, start - 1) ? walkStart(text, start - 1) : start;

const walkEnd = (text: string, end: number): number =>
  end < text.length && isWordAt(text, end) ? walkEnd(text, end + 1) : end;

const extendStart = (words: WordText, start: number) => {
  const walked = walkStart(words.text, start);

  return Option.match(wordSegmentAt(words, start), {
    onNone: () => walked,
    onSome: ({ index }) => Math.max(walked, index),
  });
};

const extendEnd = (words: WordText, end: number) => {
  const walked = walkEnd(words.text, end);

  return Option.match(wordSegmentAt(words, end - 1), {
    onNone: () => walked,
    onSome: ({ index, segment }) => Math.min(walked, index + segment.length),
  });
};

const trimStart = (text: string, start: number, end: number): number =>
  start < end && isWhitespaceAt(text, start) ? trimStart(text, start + 1, end) : start;

const trimEnd = (text: string, start: number, end: number): number =>
  end > start && isWhitespaceAt(text, end - 1) ? trimEnd(text, start, end - 1) : end;

export const snapToWordBoundaries = ({ text, start, end }: SnapToWordBoundariesOptions) => {
  const trimmedStart = trimStart(text, start, end);
  const trimmedEnd = trimEnd(text, trimmedStart, end);

  if (trimmedStart === trimmedEnd) return { start: trimmedStart, end: trimmedStart };

  const words = { text, segments: segmentWords(text) };

  return {
    start: isWordAt(text, trimmedStart) ? extendStart(words, trimmedStart) : trimmedStart,
    end: isWordAt(text, trimmedEnd - 1) ? extendEnd(words, trimmedEnd) : trimmedEnd,
  };
};

export const rangeOverlapRatio = (left: TextRange, right: TextRange) => {
  const overlap = Math.min(left.end, right.end) - Math.max(left.start, right.start);
  const union = Math.max(left.end, right.end) - Math.min(left.start, right.start);

  return overlap > 0 && union > 0 ? overlap / union : 0;
};

const wordCountBetween = (text: string, from: number, to: number) =>
  Array.fromIterable(text.slice(Math.min(from, to), Math.max(from, to)).matchAll(WORD_TOKEN))
    .length;

export const isNearlySameRange = ({ text, left, right }: IsNearlySameRangeOptions) => {
  const overlap = rangeOverlapRatio(left, right);

  if (overlap === 0) return false;
  if (overlap >= NEARLY_SAME_MIN_OVERLAP_RATIO) return true;

  return (
    wordCountBetween(text, left.start, right.start) <= NEARLY_SAME_MAX_EDGE_WORDS &&
    wordCountBetween(text, left.end, right.end) <= NEARLY_SAME_MAX_EDGE_WORDS
  );
};
