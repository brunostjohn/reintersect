export type MatchQuality = 0 | 1 | 2 | 3 | 4;

export const MATCH_NONE = 0;
export const MATCH_FUZZY = 1;
export const MATCH_WORD_PREFIX = 2;
export const MATCH_PREFIX = 3;
export const MATCH_EXACT = 4;

export const normalize = (value: string) =>
  value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/gu, " ").trim();

export const matchQuality = (text: string, query: string): MatchQuality => {
  const normalizedText = normalize(text);
  const normalizedQuery = normalize(query);

  if (normalizedQuery.length === 0 || normalizedText.length === 0) return MATCH_NONE;
  if (normalizedText === normalizedQuery) return MATCH_EXACT;
  if (normalizedText.startsWith(normalizedQuery)) return MATCH_PREFIX;

  const textWords = [...normalizedText.split(" "), ...normalizedText.split(/[^\p{L}\p{N}]+/u)];
  const queryWords = normalizedQuery.split(" ");
  const wordPrefix = textWords.some((word) => queryWords.some((part) => word.startsWith(part)));

  return wordPrefix ? MATCH_WORD_PREFIX : MATCH_NONE;
};
