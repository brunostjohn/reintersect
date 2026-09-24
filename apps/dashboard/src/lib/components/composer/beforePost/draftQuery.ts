import { SEARCH_ANSWER_QUERY_MAX_LENGTH } from "@reintersect/backend/schema";

export const BEFORE_POST_IDLE_MS = 1000;
export const BEFORE_POST_TITLE_OVERLAP = 0.5;

const BEFORE_POST_MINIMUM_WORDS = 6;
const BEFORE_POST_CONTENT_MINIMUM_WORDS = 12;
const BEFORE_POST_CONTENT_LENGTH = 300;
const BEFORE_POST_REFETCH_WORDS = 3;

export interface DraftQuery {
  readonly query: string;
  readonly title: string;
}

const canonicalWords = (text: string) =>
  text
    .toLowerCase()
    .replace(/['‘’]/gu, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

const capWords = (words: readonly string[], maxLength: number) => {
  const joined = words.join(" ");
  if (joined.length <= maxLength) return words;

  const cut = joined.lastIndexOf(" ", maxLength);

  return cut > 0 ? joined.slice(0, cut).split(" ") : [joined.slice(0, maxLength)];
};

const uniqueWords = (text: string) => new Set(canonicalWords(text));

const sharedWords = (left: ReadonlySet<string>, right: ReadonlySet<string>) =>
  [...left].filter((word) => right.has(word)).length;

export const canonicalDraftTitle = (title: string) => canonicalWords(title).join(" ");

interface CanonicalDraftQueryOptions {
  readonly title: string;
  readonly content: string;
}

export const canonicalDraftQuery = ({ title, content }: CanonicalDraftQueryOptions) => {
  const titleWords = canonicalWords(title);
  const contentWords = canonicalWords(content);
  const body =
    contentWords.length >= BEFORE_POST_CONTENT_MINIMUM_WORDS
      ? capWords(contentWords, BEFORE_POST_CONTENT_LENGTH)
      : [];
  const words = capWords([...titleWords, ...body], SEARCH_ANSWER_QUERY_MAX_LENGTH);

  return words.length >= BEFORE_POST_MINIMUM_WORDS ? words.join(" ") : null;
};

export const tokenOverlap = (left: string, right: string) => {
  const leftWords = uniqueWords(left);
  const rightWords = uniqueWords(right);
  if (leftWords.size === 0 && rightWords.size === 0) return 1;
  if (leftWords.size === 0 || rightWords.size === 0) return 0;

  return sharedWords(leftWords, rightWords) / Math.min(leftWords.size, rightWords.size);
};

export const shouldRefetchDraftQuery = (fetched: string | null, query: string) => {
  if (fetched === null) return true;

  const fetchedWords = uniqueWords(fetched);
  const queryWords = uniqueWords(query);
  const shared = sharedWords(fetchedWords, queryWords);

  return (
    Math.max(queryWords.size - shared, fetchedWords.size - shared) >= BEFORE_POST_REFETCH_WORDS
  );
};
