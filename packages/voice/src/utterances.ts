import type { PickQuotesOptions, QuotableSegment } from "./types.ts";
import { Array, Option, Order, pipe } from "effect";
import {
  QUOTE_COUNT,
  QUOTE_FALLBACK_MIN_WORDS,
  QUOTE_MAX_FILLER,
  QUOTE_MAX_WORDS,
  QUOTE_MIN_GAP_MS,
  QUOTE_MIN_WORDS,
} from "#constants";

interface QuoteCandidate {
  readonly segment: QuotableSegment;
  readonly words: number;
  readonly score: number;
  readonly qualifies: boolean;
}

interface SpacedPickOptions {
  readonly ordered: ReadonlyArray<QuoteCandidate>;
  readonly picked: ReadonlyArray<QuoteCandidate>;
  readonly count: number;
  readonly minGapMs: number;
}

export const FILLER_PATTERN =
  /\b(um+|uh+|erm+|hmm+|like|you know|i mean|sort of|kind of|kinda|basically|actually|literally|right|okay|ok|yeah|yep|so|well|just)\b/g;

const WORD_TOKEN = /[a-z']+/g;

const WHITESPACE_RUN = /\s+/;

const SENTENCE_END = /[.!?]["')\]]*$/;

const countMatches = (text: string, pattern: RegExp) =>
  Array.fromIterable(text.matchAll(pattern)).length;

export const fillerRatio = (text: string) => {
  const lower = text.toLowerCase();

  return countMatches(lower, FILLER_PATTERN) / Math.max(1, countMatches(lower, WORD_TOKEN));
};

const trimToSentence = (tokens: ReadonlyArray<string>) =>
  pipe(
    Array.take(tokens, QUOTE_MAX_WORDS),
    Array.findLastIndex((token) => SENTENCE_END.test(token)),
    Option.map((index) => Array.take(tokens, index + 1)),
  );

const prepare = (segment: QuotableSegment): QuoteCandidate => {
  const tokens = Array.filter(segment.text.split(WHITESPACE_RUN), (token) => token.length > 0);
  const fitted = tokens.length <= QUOTE_MAX_WORDS ? Option.some(tokens) : trimToSentence(tokens);
  const kept = Option.getOrElse(fitted, () => Array.take(tokens, QUOTE_MAX_WORDS));
  const text = Array.join(kept, " ");
  const ratio = fillerRatio(text);

  return {
    segment: { ...segment, text },
    words: kept.length,
    score: kept.length * (1 - ratio) ** 2,
    qualifies: Option.isSome(fitted) && kept.length >= QUOTE_MIN_WORDS && ratio <= QUOTE_MAX_FILLER,
  };
};

const byStart = Order.combine(
  Order.mapInput(Order.number, (candidate: QuoteCandidate) => candidate.segment.startMs),
  Order.mapInput(Order.number, (candidate: QuoteCandidate) => candidate.segment.seq),
);

const byScore = Order.combine(
  Order.reverse(Order.mapInput(Order.number, (candidate: QuoteCandidate) => candidate.score)),
  byStart,
);

const byLength = Order.combine(
  Order.reverse(Order.mapInput(Order.number, (candidate: QuoteCandidate) => candidate.words)),
  byStart,
);

const pickSpaced = ({ ordered, picked, count, minGapMs }: SpacedPickOptions) =>
  Array.reduce(ordered, picked, (chosen, candidate) =>
    chosen.length < count &&
    Array.every(
      chosen,
      (kept) =>
        kept.segment.seq !== candidate.segment.seq &&
        Math.abs(kept.segment.startMs - candidate.segment.startMs) >= minGapMs,
    )
      ? [...chosen, candidate]
      : chosen,
  );

export const pickQuotes = ({
  segments,
  count = QUOTE_COUNT,
  minGapMs = QUOTE_MIN_GAP_MS,
}: PickQuotesOptions) => {
  const prepared = pipe(
    segments,
    Array.map(prepare),
    Array.filter((candidate) => candidate.words > 0),
  );

  const longest = Array.sort(prepared, byLength);
  const fallback = Array.filter(longest, ({ words }) => words >= QUOTE_FALLBACK_MIN_WORDS);

  const best = pickSpaced({
    ordered: pipe(
      prepared,
      Array.filter((candidate) => candidate.qualifies),
      Array.sort(byScore),
    ),
    picked: [],
    count,
    minGapMs,
  });

  const spaced = pickSpaced({ ordered: fallback, picked: best, count, minGapMs });
  const filled = pickSpaced({ ordered: fallback, picked: spaced, count, minGapMs: 0 });

  return pipe(
    Array.isNonEmptyReadonlyArray(filled) ? filled : Array.take(longest, 1),
    Array.sort(byStart),
    Array.map(({ segment }) => segment),
  );
};
