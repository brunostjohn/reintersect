import type { InlineSegment } from "./segments.ts";
import type { LinePrefix, UnitGap } from "./types.ts";
import { Array, Data, Match, Option } from "effect";
import { codeFence, escapeLineStart } from "./markdown.ts";
import { hasVisibleSegment, renderSegments, segmentUserIds, segmentWords } from "./segments.ts";

export type DiscordUnit = Data.TaggedEnum<{
  Inline: {
    readonly gap: UnitGap;
    readonly prefix: LinePrefix;
    readonly segments: ReadonlyArray<InlineSegment>;
  };
  Fence: {
    readonly gap: UnitGap;
    readonly language: string;
    readonly lines: ReadonlyArray<string>;
  };
}>;

export const DiscordUnit = Data.taggedEnum<DiscordUnit>();

export const GAPS: Readonly<Record<UnitGap, string>> = { line: "\n", paragraph: "\n\n" };

const NO_PREFIX: LinePrefix = { first: "", rest: "" };

interface InlineUnitOptions {
  readonly gap: UnitGap;
  readonly prefix?: LinePrefix;
  readonly segments: ReadonlyArray<InlineSegment>;
}

export const inlineUnits = ({ gap, prefix = NO_PREFIX, segments }: InlineUnitOptions) =>
  hasVisibleSegment(segments) ? [DiscordUnit.Inline({ gap, prefix, segments })] : [];

const prefixLines = (text: string, prefix: LinePrefix) =>
  Array.join(
    Array.map(
      text.split("\n"),
      (line, index) => `${index === 0 ? prefix.first : prefix.rest}${escapeLineStart(line)}`,
    ),
    "\n",
  );

export const renderUnit = (unit: DiscordUnit) =>
  DiscordUnit.$match(unit, {
    Inline: ({ prefix, segments }) => prefixLines(renderSegments(segments), prefix),
    Fence: codeFence,
  });

export const unitUserIds = (unit: DiscordUnit) =>
  unit._tag === "Inline" ? segmentUserIds(unit.segments) : [];

const longestFitting = (low: number, high: number, accepts: (size: number) => boolean): number => {
  if (low >= high) return low;

  const middle = Math.ceil((low + high) / 2);

  return accepts(middle)
    ? longestFitting(middle, high, accepts)
    : longestFitting(low, middle - 1, accepts);
};

const fits = (unit: DiscordUnit, budget: number) => renderUnit(unit).length <= budget;

const clipLines = (fence: Data.TaggedEnum.Value<DiscordUnit, "Fence">, budget: number) => {
  const linesOf = (lines: ReadonlyArray<string>) => DiscordUnit.Fence({ ...fence, lines });
  const kept = longestFitting(0, fence.lines.length, (size) =>
    fits(linesOf(Array.take(fence.lines, size)), budget),
  );
  const room = budget - renderUnit(linesOf([""])).length;

  return kept > 0
    ? Option.some(linesOf(Array.take(fence.lines, kept)))
    : Option.map(
        Option.filter(Array.head(fence.lines), () => room > 0),
        (line) => linesOf([line.slice(0, room)]),
      );
};

const clipUnit = (unit: DiscordUnit, budget: number) =>
  Match.value(unit).pipe(
    Match.withReturnType<Option.Option<DiscordUnit>>(),
    Match.tag("Inline", (inline) => {
      const words = segmentWords(inline.segments);
      const unitOf = (segments: ReadonlyArray<InlineSegment>) =>
        DiscordUnit.Inline({ ...inline, segments });
      const kept = Array.take(
        words,
        longestFitting(0, words.length, (size) => fits(unitOf(Array.take(words, size)), budget)),
      );

      return Option.liftPredicate(unitOf(kept), () => hasVisibleSegment(kept));
    }),
    Match.tag("Fence", (fence) => clipLines(fence, budget)),
    Match.exhaustive,
  );

interface FittedUnits {
  readonly text: string;
  readonly units: ReadonlyArray<DiscordUnit>;
  readonly truncated: boolean;
}

const EMPTY_FIT: FittedUnits = { text: "", units: [], truncated: false };

interface PlaceUnitOptions {
  readonly fitted: FittedUnits;
  readonly unit: DiscordUnit;
  readonly budget: number;
}

const placeUnit = ({ fitted, unit, budget }: PlaceUnitOptions): FittedUnits => {
  const gap = fitted.text.length > 0 ? GAPS[unit.gap] : "";
  const room = budget - fitted.text.length - gap.length;
  const markdown = renderUnit(unit);

  if (markdown.length <= room) {
    return { ...fitted, text: `${fitted.text}${gap}${markdown}`, units: [...fitted.units, unit] };
  }

  const clipped = Array.isNonEmptyReadonlyArray(fitted.units)
    ? Option.none()
    : clipUnit(unit, room);

  return Option.match(clipped, {
    onNone: () => ({ ...fitted, truncated: true }),
    onSome: (kept) => ({
      text: `${fitted.text}${gap}${renderUnit(kept)}`,
      units: [...fitted.units, kept],
      truncated: true,
    }),
  });
};

interface FitUnitsOptions {
  readonly units: ReadonlyArray<DiscordUnit>;
  readonly budget: number;
}

export const fitUnits = ({ units, budget }: FitUnitsOptions) =>
  Array.reduce(units, EMPTY_FIT, (fitted, unit) =>
    fitted.truncated ? fitted : placeUnit({ fitted, unit, budget }),
  );
