import type { TextAnchor } from "./schema";
import type { TextRange } from "./textAnchor";
import { Array, Option, Order, pipe } from "effect";
import { normalizeAnchorNeedle, normalizeAnchorText } from "./normalizeAnchorText";
import { contextScore, exactRanges, occurrenceIndexes } from "./occurrences";

interface ResolveTextAnchorOptions {
  readonly text: string;
  readonly anchor: TextAnchor;
}

const nearestRange = (text: string, anchor: TextAnchor, ranges: readonly TextRange[]) =>
  Array.head(
    Array.sort(
      ranges,
      Order.combineAll([
        Order.mapInput(Order.number, (range: TextRange) => Math.abs(range.start - anchor.start)),
        Order.mapInput(Order.reverse(Order.number), (range: TextRange) =>
          contextScore(text, anchor, range),
        ),
        Order.mapInput(Order.number, (range: TextRange) => range.start),
      ]),
    ),
  );

const normalizedRanges = (text: string, anchor: TextAnchor) => {
  const needle = normalizeAnchorNeedle(anchor.exact);
  const normalized = normalizeAnchorText(text);

  if (needle === "") return [];

  return Array.filterMap(occurrenceIndexes(normalized.text, needle), (index) =>
    Option.all({
      first: Array.get(normalized.units, index),
      last: Array.get(normalized.units, index + needle.length - 1),
    }).pipe(Option.map(({ first, last }) => ({ start: first.rawStart, end: last.rawEnd }))),
  );
};

export const resolveTextAnchor = ({ text, anchor }: ResolveTextAnchorOptions) =>
  pipe(
    nearestRange(text, anchor, exactRanges(text, anchor)),
    Option.orElse(() => nearestRange(text, anchor, normalizedRanges(text, anchor))),
    Option.getOrNull,
  );
