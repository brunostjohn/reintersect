import type { PostsSearchDocument } from "@reintersect/backend/meilisearch";
import type { Hit, MultiSearchQueryWithFederation } from "meilisearch";
import { EMBEDDER_NAME_BY_INDEX } from "@reintersect/effect/types";
import { Schema } from "effect";

export const SIMILAR_CONVERSATIONS_LIMIT = 3;
export const SIMILAR_RANKING_SCORE_THRESHOLD = 0.45;
// Local runtimes search keyword-only (no embedders), where even a near-duplicate title scores
// far below the hybrid threshold (~0.29 on seed data), so the deployed bar would make the
// accordion unreachable in development.
export const SIMILAR_LOCAL_RANKING_SCORE_THRESHOLD = 0.2;
export const SIMILAR_SEMANTIC_RATIO = 0.85;
export const CROSS_CIRCLE_WEIGHT = 0.8;
export const SIMILAR_QUERY_DEBOUNCE_MS = 1000;

const MIN_TITLE_WORDS = 3;
const CONTENT_CHAR_LIMIT = 200;
const QUERY_CHAR_LIMIT = 500;

// The index also makes authorName searchable; it is deliberately excluded here because a draft
// that mentions a person must not keyword-match everything that person has ever posted. The
// semantic half is unaffected: embeddings come from the document template, which has no author.
const SEARCHED_ATTRIBUTES = [
  "titleWithoutMarkdown",
  "betterTitle",
  "summaryWithoutMarkdown",
  "contentWithoutMarkdown",
];

export type SimilarConversationHit = Pick<
  Hit<PostsSearchDocument>,
  "_federation" | "betterTitle" | "id" | "titleWithoutMarkdown"
> &
  Required<Pick<Hit<PostsSearchDocument>, "_rankingScore">> & {
    circle: Pick<PostsSearchDocument["circle"], "emoji" | "id" | "name" | "slug">;
  };

export const SimilarConversationHitSchema: Schema.Schema<SimilarConversationHit> = Schema.Struct({
  id: Schema.String,
  betterTitle: Schema.String,
  circle: Schema.Struct({
    emoji: Schema.String,
    id: Schema.String,
    name: Schema.String,
    slug: Schema.String,
  }),
  titleWithoutMarkdown: Schema.String,
  _rankingScore: Schema.Number,
  _federation: Schema.optional(
    Schema.Struct({
      indexUid: Schema.String,
      queriesPosition: Schema.Number,
      weightedRankingScore: Schema.Number,
    }),
  ),
});

const collapseWhitespace = (text: string) => text.replace(/\s+/g, " ").trim();

interface SimilarQueryTextOptions {
  title: string;
  content: string;
}

export const getSimilarQueryText = ({ title, content }: SimilarQueryTextOptions) => {
  const cleanTitle = collapseWhitespace(title);
  if (cleanTitle.split(" ").filter(Boolean).length < MIN_TITLE_WORDS) return null;

  const cleanContent = collapseWhitespace(content).slice(0, CONTENT_CHAR_LIMIT);
  return [cleanTitle, cleanContent].filter(Boolean).join(" ").slice(0, QUERY_CHAR_LIMIT);
};

interface BuildSimilarQueriesOptions {
  queryText: string;
  teamId: string | undefined;
  localRuntime: boolean;
}

export const buildSimilarConversationQueries = ({
  queryText,
  teamId,
  localRuntime,
}: BuildSimilarQueriesOptions): MultiSearchQueryWithFederation[] => {
  const base = {
    indexUid: "posts",
    q: queryText,
    attributesToSearchOn: [...SEARCHED_ATTRIBUTES],
    showRankingScore: true,
    rankingScoreThreshold: localRuntime
      ? SIMILAR_LOCAL_RANKING_SCORE_THRESHOLD
      : SIMILAR_RANKING_SCORE_THRESHOLD,
    ...(!localRuntime && {
      hybrid: {
        embedder: EMBEDDER_NAME_BY_INDEX.posts,
        semanticRatio: SIMILAR_SEMANTIC_RATIO,
      },
    }),
  } satisfies MultiSearchQueryWithFederation;

  if (!teamId) return [base];

  // Disjoint filters, so the two federated queries can never return the same document; the
  // weight difference is what ranks same-circle matches above equally-similar cross-circle ones.
  return [
    {
      ...base,
      filter: `teamId = "${teamId}"`,
      federationOptions: { weight: 1 },
    },
    {
      ...base,
      filter: `teamId != "${teamId}"`,
      federationOptions: { weight: CROSS_CIRCLE_WEIGHT },
    },
  ];
};
