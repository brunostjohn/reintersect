import type {
  WatchCandidate,
  WatchSearchDocument,
  WatchSearchHit,
  WatchSearchPlan,
  WatchSubject,
} from "./types.ts";
import { MeilisearchService } from "@reintersect/effect/services";
import { EMBEDDER_NAME_BY_INDEX } from "@reintersect/effect/types";
import { Array, Effect, Option, Order, pipe, Record } from "effect";
import {
  WATCH_COMMENT_SEARCH_LIMIT,
  WATCH_HYBRID_SEMANTIC_RATIO,
  WATCH_POST_SEARCH_LIMIT,
  WATCH_SEARCH_MIN_SCORE,
} from "./config.ts";

const POST_SEARCHED_ATTRIBUTES = [
  "titleWithoutMarkdown",
  "betterTitle",
  "summaryWithoutMarkdown",
  "contentWithoutMarkdown",
];

interface ScoredWatchDocument extends WatchSearchDocument {
  readonly _rankingScore?: number;
}

interface WatchSearchResult {
  readonly indexUid: string;
  readonly hits: ReadonlyArray<ScoredWatchDocument>;
}

const byScore = Order.mapInput(
  Order.reverse(Order.number),
  ({ searchScore }: WatchCandidate) => searchScore,
);

const epochSeconds = (millis: number) => Math.floor(millis / 1000);

export const watchSearchText = ({ topic, terms, description }: WatchSubject) =>
  Array.join([topic, ...terms, description], " ");

export interface WatchQueriesOptions {
  readonly organizationId: string;
  readonly plan: WatchSearchPlan;
}

export const watchQueries = ({ organizationId, plan }: WatchQueriesOptions) => {
  const circles = Array.join(
    Array.map(plan.circleIds, (id) => JSON.stringify(id)),
    ", ",
  );
  const scope = [
    `orgId = ${JSON.stringify(organizationId)}`,
    `teamId IN [${circles}]`,
    `authorKind = "member"`,
    `createdAt >= ${epochSeconds(plan.window.from)}`,
    `createdAt < ${epochSeconds(plan.window.to)}`,
  ];
  const shared = {
    q: watchSearchText(plan.watch),
    showRankingScore: true,
    rankingScoreThreshold: WATCH_SEARCH_MIN_SCORE,
  };

  return [
    {
      ...shared,
      indexUid: "comments",
      filter: Array.join([...scope, "smallTalk = false"], " AND "),
      limit: WATCH_COMMENT_SEARCH_LIMIT,
      attributesToSearchOn: ["contentWithoutMarkdown", "assetText"],
      attributesToRetrieve: ["id", "teamId", "postId", "conversationId"],
      hybrid: {
        embedder: EMBEDDER_NAME_BY_INDEX.comments,
        semanticRatio: WATCH_HYBRID_SEMANTIC_RATIO,
      },
    },
    {
      ...shared,
      indexUid: "posts",
      filter: Array.join(scope, " AND "),
      limit: WATCH_POST_SEARCH_LIMIT,
      attributesToSearchOn: [...POST_SEARCHED_ATTRIBUTES],
      attributesToRetrieve: ["id", "teamId"],
      hybrid: {
        embedder: EMBEDDER_NAME_BY_INDEX.posts,
        semanticRatio: WATCH_HYBRID_SEMANTIC_RATIO,
      },
    },
  ];
};

const commentHits = (hits: ReadonlyArray<ScoredWatchDocument>) =>
  Array.filterMap(hits, (hit) =>
    Option.map(
      Option.fromNullable(hit.conversationId ?? hit.postId),
      (postId): WatchSearchHit => ({
        postId,
        teamId: hit.teamId,
        messageIds: [hit.id],
        score: hit._rankingScore ?? 0,
      }),
    ),
  );

const postHits = (hits: ReadonlyArray<ScoredWatchDocument>) =>
  Array.map(
    hits,
    (hit): WatchSearchHit => ({
      postId: hit.id,
      teamId: hit.teamId,
      messageIds: [],
      score: hit._rankingScore ?? 0,
    }),
  );

const watchHitsOf = ({ indexUid, hits }: WatchSearchResult) =>
  indexUid === "posts" ? postHits(hits) : commentHits(hits);

export interface GroupWatchHitsOptions {
  readonly watchId: string;
  readonly hits: ReadonlyArray<WatchSearchHit>;
}

export const groupWatchHits = ({ watchId, hits }: GroupWatchHitsOptions) =>
  pipe(
    hits,
    Array.filter(({ score }) => score >= WATCH_SEARCH_MIN_SCORE),
    Array.groupBy(({ postId }) => postId),
    Record.values,
    Array.map(
      (group): WatchCandidate => ({
        watchId,
        postId: Array.headNonEmpty(group).postId,
        teamId: Array.headNonEmpty(group).teamId,
        messageIds: Array.dedupe(Array.flatMap(group, ({ messageIds }) => messageIds)),
        searchScore: Array.reduce(group, 0, (best, { score }) => Math.max(best, score)),
      }),
    ),
    Array.sort(byScore),
  );

export interface SearchWatchesOptions {
  readonly organizationId: string;
  readonly plans: ReadonlyArray<WatchSearchPlan>;
}

export const searchWatches = Effect.fn("circleAgent.watches.search")(function* ({
  organizationId,
  plans,
}: SearchWatchesOptions) {
  const meilisearch = yield* MeilisearchService;

  if (!Array.isNonEmptyReadonlyArray(plans)) return Array.empty<WatchCandidate>();

  const { results } = yield* meilisearch.multiSearch<WatchSearchDocument>({
    queries: Array.flatMap(plans, (plan) => watchQueries({ organizationId, plan })),
  });
  const perWatch = Array.chunksOf(Array.fromIterable(results), 2);
  const candidates = pipe(
    Array.zip(plans, perWatch),
    Array.flatMap(([plan, watchResults]) =>
      groupWatchHits({
        watchId: plan.watch.id,
        hits: Array.flatMap(watchResults, (result) => watchHitsOf(result)),
      }),
    ),
  );

  yield* Effect.annotateCurrentSpan({
    "circle_agent.watch_queries": plans.length * 2,
    "circle_agent.watch_candidates": candidates.length,
  });

  return candidates;
});
