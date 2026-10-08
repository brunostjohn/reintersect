import type { TextAnchor } from "./schema";
import type { TextRange } from "./textAnchor";
import { Array, Option } from "effect";

export const occurrenceIndexes = (haystack: string, needle: string) =>
  Array.unfold(haystack.indexOf(needle), (index) =>
    index < 0 ? Option.none() : Option.some([index, haystack.indexOf(needle, index + 1)] as const),
  );

export const contextScore = (text: string, anchor: TextAnchor, range: TextRange) =>
  Number(
    text.slice(Math.max(0, range.start - anchor.prefix.length), range.start) === anchor.prefix,
  ) + Number(text.slice(range.end, range.end + anchor.suffix.length) === anchor.suffix);

export const exactRanges = (text: string, anchor: TextAnchor): readonly TextRange[] =>
  Array.map(occurrenceIndexes(text, anchor.exact), (start) => ({
    start,
    end: start + anchor.exact.length,
  }));
