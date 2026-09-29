import { Array } from "effect";
import { Lexer } from "marked";

export const QUOTE_EXCERPT_CONTEXT_LENGTH = 90;

export const quoteRange = (text: string, quote: string) => {
  const pattern = quote
    .trim()
    .split(/\s+/u)
    .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("\\s+");
  if (pattern === "") return null;

  const match = new RegExp(pattern, "iu").exec(text);
  return match === null ? null : { from: match.index, to: match.index + match[0].length };
};

export const quoteExcerpt = (text: string, quote: string) => {
  const body = text.replace(/\r\n?/g, "\n");
  const range = quoteRange(body, quote);
  if (range === null) return quote;

  const [, blocks] = Array.mapAccum(Lexer.lex(body), 0, (offset, token) => [
    offset + token.raw.length,
    { from: offset, to: offset + token.raw.length },
  ]);
  const blockFrom = blocks.find((block) => block.to > range.from)?.from ?? range.from;
  const blockTo = blocks.find((block) => block.to >= range.to)?.to ?? range.to;
  const windowFrom = Math.max(blockFrom, range.from - QUOTE_EXCERPT_CONTEXT_LENGTH);
  const windowTo = Math.min(blockTo, range.to + QUOTE_EXCERPT_CONTEXT_LENGTH);
  const leadingBreak = body.slice(windowFrom, range.from).search(/\s/u);
  const trailingBreak = body.slice(range.to, windowTo).search(/\s\S*$/u);
  const from =
    windowFrom === blockFrom || leadingBreak < 0 ? windowFrom : windowFrom + leadingBreak;
  const to = windowTo === blockTo || trailingBreak < 0 ? windowTo : range.to + trailingBreak;
  const excerpt = body.slice(from, to).trim();

  return `${from > blockFrom ? "…" : ""}${excerpt}${to < blockTo ? "…" : ""}`;
};
