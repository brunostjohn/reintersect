import type { MeilisearchError } from "@reintersect/effect/errors";
import type { OverlapSource, PostHit } from "./types.ts";
import { dev } from "@reintersect/effect";
import { MeilisearchService } from "@reintersect/effect/services";
import { EMBEDDER_NAME_BY_INDEX, type PostsIndexDocument } from "@reintersect/effect/types";
import { Array, Effect, Option, Order, pipe, Record, Schema } from "effect";

export const OVERLAP_SEARCH_LIMIT = 10;

export const OVERLAP_MIN_SCORE = 0.5;

const OVERLAP_SEMANTIC_RATIO = 0.85;

const SEARCHED_ATTRIBUTES = ["titleWithoutMarkdown", "betterTitle", "summaryWithoutMarkdown"];

const POSTS_EMBEDDER = EMBEDDER_NAME_BY_INDEX.posts;

const ScoredIdHit = Schema.Struct({
  id: Schema.String,
  _rankingScore: Schema.optional(Schema.Number),
});

export const byScore = Order.reverse(Order.mapInput(Order.number, ({ score }: PostHit) => score));

const postHits = (hits: ReadonlyArray<unknown>) =>
  Array.filterMap(hits, (hit) =>
    Option.map(
      Schema.decodeUnknownOption(ScoredIdHit)(hit),
      ({ id, _rankingScore }): PostHit => ({ postId: id, score: _rankingScore ?? 0 }),
    ),
  );

export const unionHits = (hits: ReadonlyArray<PostHit>) =>
  pipe(
    hits,
    Array.groupBy(({ postId }) => postId),
    Record.toEntries,
    Array.map(
      ([postId, found]): PostHit => ({
        postId,
        score: Array.max(
          Array.map(found, ({ score }) => score),
          Order.number,
        ),
      }),
    ),
    Array.sort(byScore),
  );

const overlapFilter = (organizationId: string, circleIds: ReadonlyArray<string>) =>
  `orgId = ${JSON.stringify(organizationId)} AND teamId IN ${JSON.stringify(circleIds)}`;

const searchSkipped = (search: string, teamId: string) => (error: MeilisearchError) =>
  Effect.logWarning("Overlap candidate search failed; looking without it", {
    teamId,
    search,
    error: error._tag,
  }).pipe(Effect.as(Array.empty<PostHit>()));

export interface SearchOverlapPostsOptions {
  readonly source: OverlapSource;
  readonly circleIds: ReadonlyArray<string>;
}

export const searchOverlapPosts = Effect.fn("circleChat.overlap.search")(function* ({
  source,
  circleIds,
}: SearchOverlapPostsOptions) {
  const meilisearch = yield* MeilisearchService;

  const filter = overlapFilter(source.scope.organizationId, circleIds);
  const shared = {
    filter,
    limit: OVERLAP_SEARCH_LIMIT,
    showRankingScore: true,
    rankingScoreThreshold: OVERLAP_MIN_SCORE,
    attributesToRetrieve: ["id"],
  };
  const [similar, matches] = yield* Effect.all(
    [
      meilisearch.similarPosts({ ...shared, id: source.postId, embedder: POSTS_EMBEDDER }).pipe(
        Effect.map(({ hits }) => postHits(hits)),
        Effect.catchTag("MeilisearchError", searchSkipped("similar", source.scope.teamId)),
      ),
      meilisearch
        .multiSearch<PostsIndexDocument>({
          queries: [
            {
              ...shared,
              indexUid: "posts",
              q: source.queryText,
              attributesToSearchOn: SEARCHED_ATTRIBUTES,
              ...(dev
                ? {}
                : { hybrid: { embedder: POSTS_EMBEDDER, semanticRatio: OVERLAP_SEMANTIC_RATIO } }),
            },
          ],
        })
        .pipe(
          Effect.map(({ results }) =>
            postHits(Array.flatMap(Array.fromIterable(results), ({ hits }) => hits)),
          ),
          Effect.catchTag("MeilisearchError", searchSkipped("hybrid", source.scope.teamId)),
        ),
    ],
    { concurrency: 2 },
  );

  return unionHits([...similar, ...matches]);
});
