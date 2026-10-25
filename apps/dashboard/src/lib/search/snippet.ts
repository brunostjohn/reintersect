import type { SnippetToken } from "./types";
import { Array } from "effect";

export const SNIPPET_CONTEXT_CHARS = 50;

export interface MatchPosition {
  start: number;
  length: number;
}

export interface MatchesPositionHit {
  _matchesPosition?: Partial<Record<string, readonly MatchPosition[]>>;
}

export interface MatchedField<Field extends string> {
  field: Field;
  text: string;
  matches: readonly MatchPosition[];
}

const ELLIPSIS: SnippetToken = { text: "…", highlighted: false };

const CLOCK = String.raw`(?:\d+:)?\d+:\d{2}`;

const SPEAKER_AHEAD = String.raw`(?=[^\s:\[\]][^\n:\[\]]{0,119}(?:: |…$))`;

const TRANSCRIPT_MARKERS = [
  new RegExp(String.raw`(?<=^|[\s…])\[${CLOCK}\] ${SPEAKER_AHEAD}`, "gu"),
  new RegExp(String.raw`(?<=^…)(?:\d+:)*\d+\] ${SPEAKER_AHEAD}`, "gu"),
  /(?<=\s)\[[\d:]*(?=…$)/gu,
];

const markerRanges = (text: string) =>
  Array.flatMap(TRANSCRIPT_MARKERS, (pattern) =>
    Array.map(Array.fromIterable(text.matchAll(pattern)), (match) => {
      const start = match.index ?? 0;

      return { start, end: start + match[0].length };
    }),
  );

export const withoutTranscriptMarkers = (tokens: readonly SnippetToken[]) => {
  const ranges = markerRanges(
    Array.join(
      Array.map(tokens, ({ text }) => text),
      "",
    ),
  );

  if (!Array.isNonEmptyReadonlyArray(ranges)) return tokens;

  const offsets = Array.scan(tokens, 0, (offset, token) => offset + token.text.length);
  const removed = (at: number) => Array.some(ranges, ({ start, end }) => at >= start && at < end);

  return Array.flatMap(tokens, (token, index) => {
    const offset = offsets[index] ?? 0;
    const text = token.text
      .split("")
      .filter((_, at) => !removed(offset + at))
      .join("");

    return text === "" ? [] : [{ ...token, text }];
  });
};

export const textWithoutTranscriptMarkers = (text: string) =>
  Array.join(
    Array.map(withoutTranscriptMarkers([{ text, highlighted: false }]), (token) => token.text),
    "",
  );

export const matchTokens = (
  text: string,
  matches: readonly MatchPosition[],
  contextChars = SNIPPET_CONTEXT_CHARS,
): SnippetToken[] => {
  const bytes = new TextEncoder().encode(text);
  const decoder = new TextDecoder();
  const characterMatches = matches.map(({ start, length }) => ({
    start: decoder.decode(bytes.subarray(0, start)).length,
    length: decoder.decode(bytes.subarray(start, start + length)).length,
  }));
  const [firstMatch] = characterMatches;

  if (!firstMatch) return [];

  const windowStart = Math.max(0, firstMatch.start - contextChars);
  const wordBoundary = text.indexOf(" ", windowStart);
  const truncated = windowStart > 0;
  const startIndex =
    truncated && wordBoundary !== -1 && wordBoundary < firstMatch.start
      ? wordBoundary + 1
      : windowStart;

  const { tokens, cursor } = characterMatches.reduce(
    (state, match) => {
      const end = match.start + match.length;
      const gap: SnippetToken[] =
        match.start > state.cursor
          ? [{ text: text.slice(state.cursor, match.start), highlighted: false }]
          : [];

      return {
        tokens: [
          ...state.tokens,
          ...gap,
          { text: text.slice(match.start, end), highlighted: true },
        ],
        cursor: end,
      };
    },
    { tokens: truncated ? [ELLIPSIS] : [], cursor: startIndex },
  );

  const tail: SnippetToken[] =
    cursor < text.length ? [{ text: text.slice(cursor), highlighted: false }] : [];

  return [...tokens, ...tail];
};

export const pickMatchedField = <Field extends string>(
  hit: Partial<Record<Field, string>> & MatchesPositionHit,
  fieldsInOrder: readonly Field[],
): MatchedField<Field> | null => {
  const [found] = fieldsInOrder.flatMap((field) => {
    const text = hit[field];
    const matches = hit._matchesPosition?.[field];

    return matches && text !== undefined ? [{ field, text, matches }] : [];
  });

  return found ?? null;
};
