import { Either } from "effect";

export interface EditOperation {
  readonly oldText: string;
  readonly newText: string;
}

export interface LineRange {
  readonly startLine: number;
  readonly endLine: number;
}

export type EditPlanFailure =
  | { readonly _tag: "EditTargetNotFound"; readonly editIndex: number }
  | {
      readonly _tag: "EditTargetAmbiguous";
      readonly editIndex: number;
      readonly matchCount: number;
      readonly matchingLineRanges: ReadonlyArray<LineRange>;
    }
  | {
      readonly _tag: "EditTargetsOverlap";
      readonly editIndex: number;
      readonly overlappingEditIndex: number;
      readonly matchingLineRanges: ReadonlyArray<LineRange>;
    };

const OCCURRENCE_SCAN_LIMIT = 21;
const REPORTED_RANGE_LIMIT = 20;

const occurrences = (content: string, target: string) => {
  const collect = (from: number, found: ReadonlyArray<number>): ReadonlyArray<number> => {
    if (found.length >= OCCURRENCE_SCAN_LIMIT) return found;
    const index = content.indexOf(target, from);

    return index === -1 ? found : collect(index + target.length, [...found, index]);
  };

  return collect(0, []);
};

export const lineRangeAt = (content: string, index: number, target: string): LineRange => {
  const startLine = content.slice(0, index).split("\n").length;

  return { startLine, endLine: startLine + target.split("\n").length - 1 };
};

interface PlannedSpan {
  readonly editIndex: number;
  readonly start: number;
  readonly end: number;
  readonly newText: string;
  readonly oldText: string;
}

export const planEdits = (
  content: string,
  edits: ReadonlyArray<EditOperation>,
): Either.Either<string, EditPlanFailure> => {
  const located = edits.map((edit, editIndex) => ({
    editIndex,
    edit,
    found: occurrences(content, edit.oldText),
  }));
  const missing = located.find(({ found }) => found.length === 0);
  if (missing !== undefined) {
    return Either.left({ _tag: "EditTargetNotFound", editIndex: missing.editIndex });
  }
  const ambiguous = located.find(({ found }) => found.length > 1);
  if (ambiguous !== undefined) {
    return Either.left({
      _tag: "EditTargetAmbiguous",
      editIndex: ambiguous.editIndex,
      matchCount: ambiguous.found.length,
      matchingLineRanges: ambiguous.found
        .slice(0, REPORTED_RANGE_LIMIT)
        .map((index) => lineRangeAt(content, index, ambiguous.edit.oldText)),
    });
  }

  const spans: ReadonlyArray<PlannedSpan> = located
    .map(({ editIndex, edit, found }) => ({
      editIndex,
      start: found[0] ?? 0,
      end: (found[0] ?? 0) + edit.oldText.length,
      newText: edit.newText,
      oldText: edit.oldText,
    }))
    .sort((left, right) => left.start - right.start);
  const overlap = spans.find((span, position) => {
    const previous = spans[position - 1];

    return previous !== undefined && previous.end > span.start;
  });
  if (overlap !== undefined) {
    const previous = spans[spans.indexOf(overlap) - 1];

    return Either.left({
      _tag: "EditTargetsOverlap",
      editIndex: overlap.editIndex,
      overlappingEditIndex: previous?.editIndex ?? overlap.editIndex,
      matchingLineRanges: [previous, overlap].flatMap((span) =>
        span === undefined ? [] : [lineRangeAt(content, span.start, span.oldText)],
      ),
    });
  }

  return Either.right(
    [...spans]
      .reverse()
      .reduce(
        (current, span) =>
          `${current.slice(0, span.start)}${span.newText}${current.slice(span.end)}`,
        content,
      ),
  );
};
