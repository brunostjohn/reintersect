import { Array, Match, Option, pipe } from "effect";
import diff from "fast-diff";
import { resolveTextAnchor } from "./resolveTextAnchor";
import { TEXT_ANCHOR_EXACT_MAX_LENGTH, type TextAnchor } from "./schema";
import { createTextAnchor } from "./textAnchor";

type DiffOperation = readonly [-1 | 0 | 1, string];

interface RemapTextAnchorOptions {
  readonly oldText: string;
  readonly newText: string;
  readonly anchor: TextAnchor;
}

interface MapOffsetOptions {
  readonly operations: readonly DiffOperation[];
  readonly offset: number;
  readonly shiftOnInsertAtOffset: boolean;
}

interface OffsetCursor {
  readonly oldPosition: number;
  readonly newPosition: number;
  readonly mapped: Option.Option<number>;
}

const INITIAL_CURSOR: OffsetCursor = { oldPosition: 0, newPosition: 0, mapped: Option.none() };

const advanceCursor = (
  { offset, shiftOnInsertAtOffset }: Omit<MapOffsetOptions, "operations">,
  cursor: OffsetCursor,
  [kind, value]: DiffOperation,
): OffsetCursor => {
  const resolved = (position: number) => ({ ...cursor, mapped: Option.some(position) });

  return pipe(
    Match.value(kind),
    Match.when(0, () =>
      cursor.oldPosition + value.length > offset
        ? resolved(cursor.newPosition + offset - cursor.oldPosition)
        : {
            ...cursor,
            oldPosition: cursor.oldPosition + value.length,
            newPosition: cursor.newPosition + value.length,
          },
    ),
    Match.when(1, () =>
      cursor.oldPosition < offset || (cursor.oldPosition === offset && shiftOnInsertAtOffset)
        ? { ...cursor, newPosition: cursor.newPosition + value.length }
        : resolved(cursor.newPosition),
    ),
    Match.when(-1, () =>
      cursor.oldPosition + value.length > offset
        ? resolved(cursor.newPosition)
        : { ...cursor, oldPosition: cursor.oldPosition + value.length },
    ),
    Match.exhaustive,
  );
};

const mapOffset = ({ operations, ...options }: MapOffsetOptions) => {
  const cursor = Array.reduce(operations, INITIAL_CURSOR, (current, operation) =>
    Option.isSome(current.mapped) ? current : advanceCursor(options, current, operation),
  );

  return Option.getOrElse(
    cursor.mapped,
    () => cursor.newPosition + options.offset - cursor.oldPosition,
  );
};

export const remapTextAnchor = ({ oldText, newText, anchor }: RemapTextAnchorOptions) => {
  const range = resolveTextAnchor({ text: oldText, anchor });

  if (range === null) return anchor;

  const operations = diff(oldText, newText);
  const start = mapOffset({ operations, offset: range.start, shiftOnInsertAtOffset: true });
  const end = mapOffset({ operations, offset: range.end, shiftOnInsertAtOffset: false });

  if (end <= start || end - start > TEXT_ANCHOR_EXACT_MAX_LENGTH) return anchor;

  return createTextAnchor({ text: newText, start, end });
};
