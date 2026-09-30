import { memoryTokens } from "@reintersect/agent-memory";
import { HashSet } from "effect";

const MIN_CONTENT_TOKEN_LENGTH = 3;

const MIN_STEMMED_LENGTH = 4;

const NUMERIC_TOKEN = /^\d+$/;

const STOPWORDS = HashSet.make(
  "the",
  "and",
  "for",
  "with",
  "that",
  "this",
  "from",
  "our",
  "are",
  "was",
  "were",
  "has",
  "have",
  "had",
  "per",
  "its",
  "their",
  "they",
  "them",
  "what",
  "when",
  "will",
  "would",
  "not",
  "but",
  "you",
  "your",
  "all",
  "any",
  "can",
  "about",
  "into",
  "than",
  "then",
  "also",
  "just",
  "more",
  "most",
  "some",
  "very",
  "told",
  "said",
  "says",
);

const stem = (token: string) =>
  token.length >= MIN_STEMMED_LENGTH && token.endsWith("s") ? token.slice(0, -1) : token;

export const debriefContentTokens = (text: string) =>
  HashSet.map(
    HashSet.filter(
      memoryTokens(text),
      (token) =>
        token.length >= MIN_CONTENT_TOKEN_LENGTH &&
        !NUMERIC_TOKEN.test(token) &&
        !HashSet.has(STOPWORDS, token),
    ),
    stem,
  );

export const tokenOverlap = (left: HashSet.HashSet<string>, right: HashSet.HashSet<string>) => {
  const smaller = Math.min(HashSet.size(left), HashSet.size(right));

  return smaller === 0 ? 0 : HashSet.size(HashSet.intersection(left, right)) / smaller;
};
