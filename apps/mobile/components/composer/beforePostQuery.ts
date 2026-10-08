import type { MultiSearchQueryWithFederation } from "meilisearch";
import { SEARCH_ANSWER_QUERY_MAX_LENGTH } from "@reintersect/backend/schema";
import { Schema } from "effect";

export const BEFORE_POST_IDLE_MS = 1000;
export const BEFORE_POST_TITLE_OVERLAP = 0.5;
export const SIMILAR_CONVERSATIONS_LIMIT = 3;

const SIMILAR_RANKING_SCORE_THRESHOLD = 0.45;
const SIMILAR_LOCAL_RANKING_SCORE_THRESHOLD = 0.2;
const SIMILAR_SEMANTIC_RATIO = 0.85;
const CROSS_CIRCLE_WEIGHT = 0.8;
const POSTS_EMBEDDER = "posts-openai";
const SIMILAR_MIN_TITLE_WORDS = 3;
const SIMILAR_CONTENT_CHAR_LIMIT = 200;
const SIMILAR_QUERY_CHAR_LIMIT = 500;
const SETTLED_MINIMUM_WORDS = 6;
const SETTLED_CONTENT_MINIMUM_WORDS = 12;
const SETTLED_CONTENT_LENGTH = 300;
const SETTLED_REFETCH_WORDS = 3;

const SEARCHED_ATTRIBUTES = [
  "titleWithoutMarkdown",
  "betterTitle",
  "summaryWithoutMarkdown",
  "contentWithoutMarkdown",
];

export const SimilarConversationHitSchema = Schema.Struct({
  id: Schema.String,
  betterTitle: Schema.String,
  titleWithoutMarkdown: Schema.String,
  circle: Schema.Struct({
    emoji: Schema.optional(Schema.NullOr(Schema.String)),
    id: Schema.String,
    name: Schema.String,
    slug: Schema.String,
  }),
  _rankingScore: Schema.Number,
  _federation: Schema.optional(Schema.Struct({ weightedRankingScore: Schema.Number })),
});

export type SimilarConversationHit = typeof SimilarConversationHitSchema.Type;

export interface DraftText {
  readonly title: string;
  readonly content: string;
}

const collapseWhitespace = (text: string) => text.replace(/\s+/g, " ").trim();

export const similarQueryText = ({ title, content }: DraftText) => {
  const cleanTitle = collapseWhitespace(title);
  if (cleanTitle.split(" ").filter(Boolean).length < SIMILAR_MIN_TITLE_WORDS) return null;

  const cleanContent = collapseWhitespace(content).slice(0, SIMILAR_CONTENT_CHAR_LIMIT);
  return [cleanTitle, cleanContent].filter(Boolean).join(" ").slice(0, SIMILAR_QUERY_CHAR_LIMIT);
};

interface SimilarQueriesOptions {
  readonly queryText: string;
  readonly teamId: string | undefined;
  readonly localRuntime: boolean;
}

export const similarConversationQueries = ({
  queryText,
  teamId,
  localRuntime,
}: SimilarQueriesOptions): MultiSearchQueryWithFederation[] => {
  const base = {
    attributesToSearchOn: SEARCHED_ATTRIBUTES,
    indexUid: "posts",
    q: queryText,
    rankingScoreThreshold: localRuntime
      ? SIMILAR_LOCAL_RANKING_SCORE_THRESHOLD
      : SIMILAR_RANKING_SCORE_THRESHOLD,
    showRankingScore: true,
    ...(localRuntime
      ? {}
      : { hybrid: { embedder: POSTS_EMBEDDER, semanticRatio: SIMILAR_SEMANTIC_RATIO } }),
  } satisfies MultiSearchQueryWithFederation;

  if (!teamId) return [base];

  return [
    { ...base, federationOptions: { weight: 1 }, filter: `teamId = "${teamId}"` },
    {
      ...base,
      federationOptions: { weight: CROSS_CIRCLE_WEIGHT },
      filter: `teamId != "${teamId}"`,
    },
  ];
};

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

export const settledQueryText = ({ title, content }: DraftText) => {
  const contentWords = canonicalWords(content);
  const body =
    contentWords.length >= SETTLED_CONTENT_MINIMUM_WORDS
      ? capWords(contentWords, SETTLED_CONTENT_LENGTH)
      : [];
  const words = capWords([...canonicalWords(title), ...body], SEARCH_ANSWER_QUERY_MAX_LENGTH);

  return words.length >= SETTLED_MINIMUM_WORDS ? words.join(" ") : null;
};

export const tokenOverlap = (left: string, right: string) => {
  const leftWords = uniqueWords(left);
  const rightWords = uniqueWords(right);
  if (leftWords.size === 0 && rightWords.size === 0) return 1;
  if (leftWords.size === 0 || rightWords.size === 0) return 0;

  return sharedWords(leftWords, rightWords) / Math.min(leftWords.size, rightWords.size);
};

export const shouldRefetchSettled = (fetched: string | null, query: string) => {
  if (fetched === null) return true;

  const fetchedWords = uniqueWords(fetched);
  const queryWords = uniqueWords(query);
  const shared = sharedWords(fetchedWords, queryWords);

  return Math.max(queryWords.size - shared, fetchedWords.size - shared) >= SETTLED_REFETCH_WORDS;
};
