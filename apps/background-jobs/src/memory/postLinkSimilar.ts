import { MeilisearchService } from "@reintersect/effect/services";
import { EMBEDDER_NAME_BY_INDEX, type PostsIndexDocument } from "@reintersect/effect/types";
import { Array, Effect, HashSet, Option, Order, pipe, Record } from "effect";

const POSTS_EMBEDDER = EMBEDDER_NAME_BY_INDEX.posts;

const SIMILAR_CANDIDATE_LIMIT = 5;

const SIMILAR_RANKING_SCORE_THRESHOLD = 0.45;

const HYBRID_SEMANTIC_RATIO = 0.85;

const HYBRID_SEARCHED_ATTRIBUTES = [
  "titleWithoutMarkdown",
  "betterTitle",
  "summaryWithoutMarkdown",
  "contentWithoutMarkdown",
];

export const SIMILAR_QUERY_CHAR_LIMIT = 500;

export interface SimilarCandidate {
  readonly postId: string;
  readonly score: number;
}

export interface SimilarCandidateOptions {
  readonly excluded: ReadonlyArray<string>;
  readonly organizationId: string;
  readonly postId: string;
  readonly queryText: string;
}

interface ScoredHit {
  readonly id: string;
  readonly _rankingScore?: number;
}

const byScore = Order.mapInput(
  Order.reverse(Order.number),
  (candidate: SimilarCandidate) => candidate.score,
);

const skipped = (reason: string, postId: string) => (cause: unknown) =>
  Effect.logWarning("Skipped a post link candidate search", { cause, postId, reason }).pipe(
    Effect.as(Option.none<ReadonlyArray<ScoredHit>>()),
  );

const scoredCandidates = (hits: ReadonlyArray<ScoredHit>) =>
  Array.map(hits, ({ _rankingScore, id }) => ({ postId: id, score: _rankingScore ?? 0 }));

export const similarPostCandidates = Effect.fn("memory.postLinks.similarCandidates")(function* ({
  excluded,
  organizationId,
  postId,
  queryText,
}: SimilarCandidateOptions) {
  const meilisearch = yield* MeilisearchService;

  const filter = `orgId = ${JSON.stringify(organizationId)}`;
  const [neighbours, matches] = yield* Effect.all(
    [
      meilisearch
        .similarPosts({
          id: postId,
          filter,
          embedder: POSTS_EMBEDDER,
          limit: SIMILAR_CANDIDATE_LIMIT,
          rankingScoreThreshold: SIMILAR_RANKING_SCORE_THRESHOLD,
          showRankingScore: true,
          attributesToRetrieve: ["id"],
        })
        .pipe(
          Effect.map(
            (response): Option.Option<ReadonlyArray<ScoredHit>> => Option.some(response.hits),
          ),
          Effect.catchAll(skipped("similar", postId)),
        ),
      meilisearch
        .multiSearch<PostsIndexDocument>({
          queries: [
            {
              indexUid: "posts",
              q: queryText,
              filter,
              limit: SIMILAR_CANDIDATE_LIMIT,
              attributesToSearchOn: HYBRID_SEARCHED_ATTRIBUTES,
              attributesToRetrieve: ["id"],
              showRankingScore: true,
              rankingScoreThreshold: SIMILAR_RANKING_SCORE_THRESHOLD,
              hybrid: { embedder: POSTS_EMBEDDER, semanticRatio: HYBRID_SEMANTIC_RATIO },
            },
          ],
        })
        .pipe(
          Effect.map(
            ({ results }): Option.Option<ReadonlyArray<ScoredHit>> =>
              Option.some(
                pipe(
                  Array.fromIterable(results),
                  Array.flatMap(({ hits }) => hits),
                ),
              ),
          ),
          Effect.catchAll(skipped("hybrid", postId)),
        ),
    ],
    { concurrency: 2 },
  );

  if (Option.isNone(neighbours) && Option.isNone(matches)) {
    return Option.none<ReadonlyArray<SimilarCandidate>>();
  }

  const dropped = HashSet.fromIterable(Array.append(excluded, postId));
  const found = pipe(
    Array.appendAll(
      scoredCandidates(Option.getOrElse(neighbours, () => Array.empty<ScoredHit>())),
      scoredCandidates(Option.getOrElse(matches, () => Array.empty<ScoredHit>())),
    ),
    Array.filter(({ postId: candidateId }) => !HashSet.has(dropped, candidateId)),
    Array.groupBy(({ postId: candidateId }) => candidateId),
    Record.toEntries,
    Array.map(([candidateId, scored]) => ({
      postId: candidateId,
      score: Math.max(...Array.map(scored, ({ score }) => score)),
    })),
    Array.sort(byScore),
  );

  return Option.some(found);
});
