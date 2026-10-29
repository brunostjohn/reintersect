import type { StoryOpAt, StoryPassContext } from "#stories/write/types";
import { Array, Option, String } from "effect";
import { storyOpSentences, storyRunCites } from "#stories/write/ops";
import { storyWordCount } from "#stories/write/simulate";
import { opProblem, quoted } from "./problem.ts";

export const STORY_QUOTE_MIN_WORDS = 2;

const QUOTED_SPAN = /“([^”]*)”|"([^"]*)"/g;

const ELISION = /\s*(?:…|\.\.\.)\s*/;

const EDGE_PUNCTUATION = /^[\s.,!?;:…]+|[\s.,!?;:…]+$/g;

const TYPOGRAPHIC_APOSTROPHES = /[‘’`]/g;

const QUOTE_STAND_IN = "a quote";

interface QuotedSpan {
  readonly start: number;
  readonly end: number;
  readonly inner: string;
}

interface TextPart {
  readonly text: string;
  readonly quote: boolean;
}

interface PartsState {
  readonly cursor: number;
  readonly parts: ReadonlyArray<TextPart>;
}

const NO_PARTS: PartsState = { cursor: 0, parts: [] };

const spansOf = (text: string) =>
  Array.filterMap(Array.fromIterable(text.matchAll(QUOTED_SPAN)), (match) =>
    Option.liftPredicate(
      {
        start: match.index,
        end: match.index + match[0].length,
        inner: match[1] ?? match[2] ?? "",
      } satisfies QuotedSpan,
      ({ inner }) => storyWordCount(inner) >= STORY_QUOTE_MIN_WORDS,
    ),
  );

const partsOf = (text: string) => {
  const { cursor, parts } = Array.reduce(
    spansOf(text),
    NO_PARTS,
    (state, span): PartsState => ({
      cursor: span.end,
      parts: [
        ...state.parts,
        { text: text.slice(state.cursor, span.start), quote: false },
        { text: text.slice(span.start, span.end), quote: true },
      ],
    }),
  );

  return [...parts, { text: text.slice(cursor), quote: false }];
};

const normalized = (text: string) =>
  text
    .normalize("NFKC")
    .replace(TYPOGRAPHIC_APOSTROPHES, "'")
    .replace(/\s+/g, " ")
    .toLowerCase()
    .trim();

const piecesOf = (inner: string) =>
  Array.filter(
    Array.map(inner.split(ELISION), (piece) => normalized(piece.replace(EDGE_PUNCTUATION, ""))),
    String.isNonEmpty,
  );

export const quotedPieces = (text: string) => Array.map(spansOf(text), ({ inner }) => inner);

export const quoteIsVerbatim = (inner: string, excerpts: ReadonlyArray<string>) =>
  Array.some(excerpts, (excerpt) => {
    const source = normalized(excerpt);

    return Array.every(piecesOf(inner), (piece) => source.includes(piece));
  });

export const scrubOutsideQuotes = (text: string, scrub: (outside: string) => string) =>
  Array.join(
    Array.map(partsOf(text), (part) => (part.quote ? part.text : scrub(part.text))),
    "",
  );

export const withoutQuotes = (text: string) =>
  Array.join(
    Array.map(partsOf(text), (part) => (part.quote ? QUOTE_STAND_IN : part.text)),
    "",
  );

export const quoteProblems = (ctx: StoryPassContext, ops: ReadonlyArray<StoryOpAt>) =>
  Array.flatMap(ops, (at) =>
    Array.flatMap(storyOpSentences(at.op), ({ text, cite }) => {
      const excerpts = Array.filterMap([...cite, ...storyRunCites(at.op)], (key) =>
        Option.map(Option.fromNullable(ctx.evidence.get(key)), ({ excerpt }) => excerpt),
      );

      return Array.filterMap(quotedPieces(text), (inner) =>
        Option.liftPredicate(
          opProblem({
            kind: "inexactQuote",
            at,
            message: `${quoted(inner)} isn't word for word in the evidence this sentence cites. Quote only the exact words of a cited entry, or say it without quotation marks.`,
          }),
          () => !quoteIsVerbatim(inner, excerpts),
        ),
      );
    }),
  );
