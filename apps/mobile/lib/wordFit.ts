import { Array, Option } from "effect";

export const ELLIPSIS = "\u2026";

const WORD = /\S+/gu;
const TRAILING_JOINERS = /[\s.,;:!?·•/\\([{\-\u2010-\u2015]+$/u;
const HYPHEN_INSIDE_WORD = /(\S)-(?=\S)/gu;

export type FitPhase =
  | { kind: "measure" }
  | { kind: "verify"; cut: number; best?: number; ceiling?: number }
  | { kind: "fits" }
  | { kind: "cut"; cut: number }
  | { kind: "overflow" };

export const MEASURE: FitPhase = { kind: "measure" };

const linesEnd = (lines: readonly string[], maxLines: number) =>
  lines.slice(0, maxLines).reduce((total, line) => total + line.length, 0);

const wordCuts = (text: string) => {
  const lastEnd = text.trimEnd().length;
  const cuts = Array.fromIterable(text.matchAll(WORD))
    .map((match) => match.index + match[0].length)
    .filter((end) => end < lastEnd)
    .map((end) => text.slice(0, end).replace(TRAILING_JOINERS, "").length)
    .filter((cut) => cut > 0);
  return Array.dedupeAdjacent(cuts);
};

export interface AdvanceFitOptions {
  phase: FitPhase;
  lines: readonly string[];
  text: string;
  numberOfLines: number;
  cutting: boolean;
}

const startCut = (cuts: readonly number[], end: number) =>
  Array.findLast(cuts, (cut) => cut <= end).pipe(Option.orElse(() => Array.head(cuts)));

export const advanceFit = ({
  phase,
  lines,
  text,
  numberOfLines,
  cutting,
}: AdvanceFitOptions): FitPhase => {
  const fits = lines.length <= numberOfLines;
  const cuts = wordCuts(text);
  if (phase.kind === "measure") {
    if (fits) return { kind: "fits" };
    if (!cutting) return { kind: "overflow" };
    return Option.match(startCut(cuts, linesEnd(lines, numberOfLines)), {
      onNone: () => ({ kind: "overflow" }),
      onSome: (start) => ({ kind: "verify", cut: start }),
    });
  }
  if (phase.kind !== "verify") return phase;
  const { cut, best, ceiling } = phase;
  if (fits) {
    return Option.match(
      Array.findFirst(cuts, (next) => next > cut && next < (ceiling ?? Number.POSITIVE_INFINITY)),
      {
        onNone: () => ({ kind: "cut", cut }),
        onSome: (next) => ({ kind: "verify", cut: next, best: cut, ceiling }),
      },
    );
  }
  if (best !== undefined) return { kind: "cut", cut: best };
  return Option.match(
    Array.findLast(cuts, (previous) => previous < cut),
    {
      onNone: () => ({ kind: "overflow" }),
      onSome: (previous) => ({ kind: "verify", cut: previous, ceiling: cut }),
    },
  );
};

export const keepHyphenatedWords = (text: string) => text.replace(HYPHEN_INSIDE_WORD, "$1\u2011");
