const WH_WORDS = new Set(["who", "what", "when", "where", "why", "how", "which", "whose", "whom"]);

const AUX_WORDS = new Set([
  "is",
  "are",
  "was",
  "were",
  "do",
  "does",
  "did",
  "can",
  "could",
  "should",
  "would",
  "will",
  "has",
  "have",
  "had",
  "may",
  "might",
]);

export const QUESTION_MIN_TOKENS = 6;

export const looksLikeQuestion = (query: string) => {
  const trimmed = query.trim().toLowerCase();
  const tokens = trimmed.split(/\s+/u).filter((token) => token.length > 0);
  const [first = ""] = tokens;
  const leading = first.replace(/^[\p{P}\p{S}]+/u, "");

  if (tokens.length === 0) return false;

  return (
    trimmed.endsWith("?") ||
    WH_WORDS.has(leading) ||
    AUX_WORDS.has(leading) ||
    tokens.length >= QUESTION_MIN_TOKENS
  );
};
