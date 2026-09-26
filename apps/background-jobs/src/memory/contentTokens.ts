import { Array, HashSet, pipe } from "effect";

const CONTENT_TOKEN_MIN_LENGTH = 3;

const PLURAL_MIN_LENGTH = 4;

const NON_WORD = /[^\p{L}\p{N}]+/gu;

export const CONTENT_STOPWORDS = HashSet.make(
  "about",
  "after",
  "again",
  "all",
  "already",
  "also",
  "and",
  "any",
  "anyone",
  "are",
  "around",
  "been",
  "before",
  "being",
  "but",
  "can",
  "could",
  "did",
  "does",
  "doing",
  "done",
  "for",
  "from",
  "get",
  "got",
  "had",
  "has",
  "have",
  "here",
  "how",
  "idea",
  "into",
  "its",
  "just",
  "know",
  "like",
  "make",
  "more",
  "most",
  "much",
  "need",
  "not",
  "now",
  "one",
  "only",
  "our",
  "out",
  "over",
  "should",
  "some",
  "still",
  "such",
  "than",
  "that",
  "the",
  "their",
  "them",
  "then",
  "there",
  "these",
  "they",
  "this",
  "those",
  "was",
  "were",
  "what",
  "when",
  "where",
  "which",
  "while",
  "who",
  "whom",
  "why",
  "will",
  "with",
  "would",
  "yet",
  "you",
  "your",
);

const stemToken = (token: string) =>
  token.length >= PLURAL_MIN_LENGTH && token.endsWith("s") ? token.slice(0, -1) : token;

const tokens = (text: string, keep: (token: string) => boolean) =>
  pipe(
    text.toLowerCase().split(NON_WORD),
    Array.filter((token) => token.length >= CONTENT_TOKEN_MIN_LENGTH && keep(token)),
    Array.map(stemToken),
  );

export const wordTokens = (text: string) => tokens(text, () => true);

export const contentTokens = (text: string) =>
  tokens(text, (token) => !HashSet.has(CONTENT_STOPWORDS, token));
