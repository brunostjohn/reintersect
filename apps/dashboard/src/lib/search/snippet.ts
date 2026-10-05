import type { SnippetToken } from "./types";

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
