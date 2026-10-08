import type { MatchesPositionHit, MatchPosition } from "./types";
import { Array, Option } from "effect";

const SNIPPET_LEAD_CHARS = 50;
const UTF8_WIDTH_THRESHOLDS = [0x80, 0x8_00, 0x1_00_00];
const NON_ASCII = /[\u0080-\uffff]/;
const WORD_BOUNDARY = /[\s.,;:!?()[\]{}<>"'`“”‘’…—–\-/\\|@#*_+=~^&%$]/;

export interface HighlightToken {
  start: number;
  text: string;
  highlighted: boolean;
}

interface HighlightOptions {
  text: string;
  matches?: readonly MatchPosition[];
  leadChars?: number;
}

interface TokenState {
  tokens: HighlightToken[];
  cursor: number;
}

const ELLIPSIS: HighlightToken = { start: -1, text: "…", highlighted: false };

interface WindowOptions {
  text: string;
  firstMatch: MatchPosition;
  leadChars: number;
}

const windowStartOf = ({ text, firstMatch, leadChars }: WindowOptions) => {
  const windowStart = Math.max(0, firstMatch.start - leadChars);
  if (windowStart === 0) return 0;
  const boundary = text.indexOf(" ", windowStart);
  return boundary === -1 || boundary >= firstMatch.start ? windowStart : boundary + 1;
};

const utf8Width = (character: string) => {
  const codePoint = character.codePointAt(0) ?? 0;
  return 1 + UTF8_WIDTH_THRESHOLDS.filter((threshold) => codePoint >= threshold).length;
};

const toCodeUnitMatches = (text: string, matches: readonly MatchPosition[]) => {
  if (!NON_ASCII.test(text)) return matches;
  const characters = Array.fromIterable(text);
  const byteOffsets = Array.scan(characters, 0, (bytes, character) => bytes + utf8Width(character));
  const unitOffsets = Array.scan(characters, 0, (units, character) => units + character.length);
  const unitAtByte = new Map(Array.zip(byteOffsets, unitOffsets));

  return matches.flatMap((match) => {
    const start = unitAtByte.get(match.start);
    const end = unitAtByte.get(match.start + match.length);
    return start === undefined || end === undefined ? [] : [{ length: end - start, start }];
  });
};

const wordStartBefore = (text: string, index: number) =>
  Array.findLastIndex(text.slice(0, index).split(""), (character) =>
    WORD_BOUNDARY.test(character),
  ).pipe(Option.match({ onNone: () => 0, onSome: (boundary) => boundary + 1 }));

const wordEndAfter = (text: string, index: number) => {
  const offset = text.slice(index).search(WORD_BOUNDARY);
  return offset === -1 ? text.length : index + offset;
};

const toWholeWords = (text: string, matches: readonly MatchPosition[]) =>
  matches.map((match) => {
    const start = wordStartBefore(text, match.start);
    return { length: wordEndAfter(text, match.start + match.length) - start, start };
  });

export const highlightTokens = ({ text, matches = [], leadChars }: HighlightOptions) => {
  const ordered = toWholeWords(text, toCodeUnitMatches(text, matches)).sort(
    (left, right) => left.start - right.start,
  );
  const [firstMatch] = ordered;
  if (!firstMatch) return [{ start: 0, text, highlighted: false }];

  const start = leadChars === undefined ? 0 : windowStartOf({ text, firstMatch, leadChars });
  const { tokens, cursor } = ordered.reduce<TokenState>(
    (state, match) => {
      const from = Math.max(match.start, state.cursor);
      const end = Math.min(text.length, Math.max(from, match.start + match.length));
      const gap: HighlightToken[] =
        from > state.cursor
          ? [{ start: state.cursor, text: text.slice(state.cursor, from), highlighted: false }]
          : [];
      const hit: HighlightToken[] =
        end > from ? [{ start: from, text: text.slice(from, end), highlighted: true }] : [];
      return { tokens: [...state.tokens, ...gap, ...hit], cursor: Math.max(state.cursor, end) };
    },
    { tokens: start > 0 ? [ELLIPSIS] : [], cursor: start },
  );
  const tail: HighlightToken[] =
    cursor < text.length ? [{ start: cursor, text: text.slice(cursor), highlighted: false }] : [];

  return [...tokens, ...tail];
};

export const matchedSnippet = <Field extends string>(
  hit: Partial<Record<Field, string>> & MatchesPositionHit,
  fieldsInOrder: readonly Field[],
) => {
  const field = fieldsInOrder.find(
    (candidate) =>
      hit[candidate] !== undefined && (hit._matchesPosition?.[candidate]?.length ?? 0) > 0,
  );
  if (field === undefined) return undefined;
  return highlightTokens({
    text: hit[field] ?? "",
    matches: hit._matchesPosition?.[field],
    leadChars: SNIPPET_LEAD_CHARS,
  });
};

export const tokensText = (tokens: readonly HighlightToken[]) =>
  tokens.map((token) => token.text).join("");

export const tokensBefore = (tokens: readonly HighlightToken[], end: number | undefined) => {
  if (end === undefined) return tokens;
  const offsets = Array.scan(tokens, 0, (offset, token) => offset + token.text.length);
  return tokens.flatMap((token, index) => {
    const offset = offsets[index] ?? end;
    return offset >= end ? [] : [{ ...token, text: token.text.slice(0, end - offset) }];
  });
};
