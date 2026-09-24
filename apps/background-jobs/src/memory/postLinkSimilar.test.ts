import { describe, expect, it } from "@effect/vitest";
import { MeilisearchError, MeilisearchSearchCause } from "@reintersect/effect/errors";
import { MeilisearchService } from "@reintersect/effect/services";
import { MeilisearchTest, MeilisearchTestLayer } from "@reintersect/effect/test";
import { Effect, Layer, Option } from "effect";
import { similarPostCandidates } from "#memory/postLinkSimilar";

const ORGANIZATION_ID = "organization-1";

const SOURCE_POST_ID = "post-source";

const searchFailure = new MeilisearchError({
  cause: new MeilisearchSearchCause({
    originalError: Option.none(),
    message: "Meilisearch is unreachable",
  }),
});

const FailingMeilisearchLayer = Layer.effect(
  MeilisearchService,
  Effect.map(MeilisearchService, (service) => ({
    ...service,
    similarPosts: () => Effect.fail(searchFailure),
    multiSearch: () => Effect.fail(searchFailure),
  })),
).pipe(Layer.provide(MeilisearchTestLayer));

const candidates = (excluded: ReadonlyArray<string> = []) =>
  similarPostCandidates({
    excluded,
    organizationId: ORGANIZATION_ID,
    postId: SOURCE_POST_ID,
    queryText: "How long should the digest window be?",
  });

describe("similarPostCandidates", () => {
  it.effect("returns no candidates and no failure when Meilisearch is unavailable", () =>
    Effect.gen(function* () {
      expect(yield* candidates()).toStrictEqual(Option.none());
    }).pipe(Effect.provide(FailingMeilisearchLayer)),
  );

  it.effect("keeps the best score per post and drops the source and the excluded posts", () =>
    Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      yield* meilisearch.setSearchResponses([
        [
          { id: "post-known", _rankingScore: 0.62 },
          { id: SOURCE_POST_ID, _rankingScore: 0.99 },
          { id: "post-mentioned", _rankingScore: 0.8 },
        ],
      ]);

      expect(yield* candidates(["post-mentioned"])).toStrictEqual(
        Option.some([{ postId: "post-known", score: 0.62 }]),
      );
    }).pipe(Effect.provide(MeilisearchTestLayer)),
  );

  it.effect("asks the similar endpoint for the embedder, threshold and workspace", () =>
    Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      yield* meilisearch.setSimilarResponse([{ id: "post-neighbour", _rankingScore: 0.71 }]);

      expect(yield* candidates()).toStrictEqual(
        Option.some([{ postId: "post-neighbour", score: 0.71 }]),
      );
      expect((yield* meilisearch.getSimilarRequests)[0]).toStrictEqual({
        id: SOURCE_POST_ID,
        filter: `orgId = "${ORGANIZATION_ID}"`,
        embedder: "posts-text",
        limit: 5,
        rankingScoreThreshold: 0.45,
        showRankingScore: true,
        attributesToRetrieve: ["id"],
      });
    }).pipe(Effect.provide(MeilisearchTestLayer)),
  );

  it.effect("filters the hybrid search to the workspace", () =>
    Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      yield* candidates();

      const requests = yield* meilisearch.getSearchRequests;

      expect(requests[0]).toMatchObject({
        indexUid: "posts",
        filter: `orgId = "${ORGANIZATION_ID}"`,
      });
    }).pipe(Effect.provide(MeilisearchTestLayer)),
  );
});
