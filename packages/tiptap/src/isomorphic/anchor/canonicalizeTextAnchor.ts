import type { TextAnchor } from "./schema";
import type { TextRange } from "./textAnchor";
import { Array, Option, Order, pipe } from "effect";
import { contextScore, exactRanges } from "./occurrences";
import { createTextAnchor } from "./textAnchor";

export type TextAnchorResolvedBy = "unique" | "start" | "context" | "nearest";

export interface CanonicalTextAnchor {
  readonly _tag: "canonical";
  readonly anchor: TextAnchor;
  readonly drift: number;
  readonly resolvedBy: TextAnchorResolvedBy;
}

export interface AbsentTextAnchor {
  readonly _tag: "absent";
}

export interface AmbiguousTextAnchor {
  readonly _tag: "ambiguous";
}

export type CanonicalizeTextAnchorResult =
  | CanonicalTextAnchor
  | AbsentTextAnchor
  | AmbiguousTextAnchor;

interface CanonicalizeTextAnchorOptions {
  readonly text: string;
  readonly anchor: TextAnchor;
}

interface CanonicalOptions extends CanonicalizeTextAnchorOptions {
  readonly range: TextRange;
  readonly resolvedBy: TextAnchorResolvedBy;
}

const ABSENT: AbsentTextAnchor = { _tag: "absent" };
const AMBIGUOUS: AmbiguousTextAnchor = { _tag: "ambiguous" };

const CONTEXT_MATCH_SCORE = 2;

const canonical = ({ text, anchor, range, resolvedBy }: CanonicalOptions): CanonicalTextAnchor => ({
  _tag: "canonical",
  anchor: createTextAnchor({ text, ...range }),
  drift: Math.abs(anchor.start - range.start),
  resolvedBy,
});

const uniquelyNearest = (anchor: TextAnchor, ranges: readonly TextRange[]) => {
  const distance = (range: TextRange) => Math.abs(range.start - anchor.start);
  const sorted = Array.sort(ranges, Order.mapInput(Order.number, distance));

  return pipe(
    Array.head(sorted),
    Option.filter((nearest) =>
      Option.match(Array.get(sorted, 1), {
        onNone: () => true,
        onSome: (runnerUp) => distance(runnerUp) !== distance(nearest),
      }),
    ),
  );
};

export const canonicalizeTextAnchor = ({
  text,
  anchor,
}: CanonicalizeTextAnchorOptions): CanonicalizeTextAnchorResult => {
  const ranges = exactRanges(text, anchor);
  if (!Array.isNonEmptyReadonlyArray(ranges)) return ABSENT;
  if (ranges.length === 1)
    return canonical({ text, anchor, range: ranges[0], resolvedBy: "unique" });

  const atStart = Array.findFirst(ranges, (range) => range.start === anchor.start);
  if (Option.isSome(atStart)) {
    return canonical({ text, anchor, range: atStart.value, resolvedBy: "start" });
  }

  const contextual = Array.filter(
    ranges,
    (range) => contextScore(text, anchor, range) === CONTEXT_MATCH_SCORE,
  );
  if (contextual.length === 1) {
    return canonical({ text, anchor, range: contextual[0], resolvedBy: "context" });
  }

  const candidates = Array.isNonEmptyReadonlyArray(contextual) ? contextual : ranges;

  return Option.match(uniquelyNearest(anchor, candidates), {
    onNone: () => AMBIGUOUS,
    onSome: (range) => canonical({ text, anchor, range, resolvedBy: "nearest" }),
  });
};
