import type { GroundedQuote, GroundedQuoteOptions, QuoteWindow } from "#referenceContext/types";
import { Array, HashSet, Option, Order, pipe } from "effect";
import { contentTokens } from "#memory/contentTokens";
import {
  REFERENCE_CONTEXT_QUOTE_MAX_CHARS,
  REFERENCE_CONTEXT_QUOTE_MIN_CHARS,
} from "#referenceContext/config";
import { splitSentences } from "#referenceContext/invariants";

const WINDOW_SENTENCES_MAX = 3;

const FALLBACK_SHARED_TOKENS_MIN = 2;

const LINE_TOKEN_WEIGHT = 2;

const HEADING_MARKER = /^\s*#{1,6}\s+/u;

const LIST_MARKER = /^\s*(?:[-*+]|\d+[.)])\s+/u;

const EMPHASIS = /[*_~`]/gu;

const INLINE_WHITESPACE = /[^\S\n]+/gu;

const WHITESPACE_RUN = /\s+/gu;

const LINE_BREAKS = /\n+/u;

const byScore = Order.mapInput(Order.reverse(Order.number), ({ score }: QuoteWindow) => score);

const whitespaceNormalised = (text: string) => text.replace(WHITESPACE_RUN, " ").trim();

const tokenSet = (text: string) => HashSet.fromIterable(contentTokens(text));

export const quoteSourceText = (markdown: string) =>
  pipe(
    markdown.split("\n"),
    Array.map((line) =>
      line
        .replace(HEADING_MARKER, "")
        .replace(LIST_MARKER, "")
        .replace(EMPHASIS, "")
        .replace(INLINE_WHITESPACE, " ")
        .trim(),
    ),
    Array.filter((line) => line.length > 0),
    Array.join("\n"),
  );

const modelQuote = ({ quote, source }: GroundedQuoteOptions) =>
  pipe(
    Option.fromNullable(quote),
    Option.map(whitespaceNormalised),
    Option.filter(
      (text) =>
        text.length >= REFERENCE_CONTEXT_QUOTE_MIN_CHARS &&
        text.length <= REFERENCE_CONTEXT_QUOTE_MAX_CHARS &&
        whitespaceNormalised(source).includes(text),
    ),
    Option.map((text): GroundedQuote => ({ source: "model", text })),
  );

const fallbackQuote = ({ line, source, thread }: GroundedQuoteOptions) => {
  const lineTokens = tokenSet(line);
  const threadTokens = tokenSet(thread);
  const sentences = pipe(
    source.split(LINE_BREAKS),
    Array.flatMap(splitSentences),
    Array.map(whitespaceNormalised),
    Array.filter((sentence) => sentence.length > 0),
  );
  const windows = Array.flatMap(sentences, (_, start) =>
    pipe(
      Array.range(1, WINDOW_SENTENCES_MAX),
      Array.filter((size) => start + size <= sentences.length),
      Array.map((size) => sentences.slice(start, start + size).join(" ")),
    ),
  );

  return pipe(
    windows,
    Array.filter(
      (text) =>
        text.length >= REFERENCE_CONTEXT_QUOTE_MIN_CHARS &&
        text.length <= REFERENCE_CONTEXT_QUOTE_MAX_CHARS,
    ),
    Array.map((text): QuoteWindow => {
      const tokens = tokenSet(text);
      const fromLine = HashSet.size(HashSet.intersection(tokens, lineTokens));
      const fromThread = HashSet.size(HashSet.intersection(tokens, threadTokens));

      return {
        score: LINE_TOKEN_WEIGHT * fromLine + fromThread,
        shared: HashSet.size(HashSet.intersection(tokens, HashSet.union(lineTokens, threadTokens))),
        text,
      };
    }),
    Array.filter(({ shared }) => shared >= FALLBACK_SHARED_TOKENS_MIN),
    Array.sort(byScore),
    Array.head,
    Option.map(({ text }): GroundedQuote => ({ source: "fallback", text })),
  );
};

export const groundedQuote = (options: GroundedQuoteOptions) =>
  pipe(
    modelQuote(options),
    Option.orElse(() => fallbackQuote(options)),
    Option.getOrNull,
  );
