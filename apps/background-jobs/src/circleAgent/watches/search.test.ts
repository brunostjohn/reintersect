import type { WatchSearchPlan } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { MeilisearchTest, MeilisearchTestLayer } from "@reintersect/effect/test";
import { Array, Effect } from "effect";
import { WATCH_SEARCH_MIN_SCORE } from "./config.ts";
import { groupWatchHits, searchWatches, watchQueries } from "./search.ts";

const PLAN: WatchSearchPlan = {
  watch: {
    id: "watch-pricing",
    teamId: "circle-home",
    topic: "Pricing changes",
    description: "Anyone discussing a change to our plan prices",
    terms: ["pricing", "tiers"],
    createdAt: new Date("2026-10-01T00:00:00.000Z"),
  },
  circleIds: ["circle-a", "circle-b"],
  window: {
    from: Date.parse("2026-10-22T10:00:00.500Z"),
    to: Date.parse("2026-10-22T10:05:00.900Z"),
  },
};

const SCOPE =
  'orgId = "org-1" AND teamId IN ["circle-a", "circle-b"] AND authorKind = "member" AND createdAt >= 1792663200 AND createdAt < 1792663500';

describe("watchQueries", () => {
  it("searches filed member messages, their attachments and new conversations in epoch seconds", () => {
    const [comments, posts] = watchQueries({ organizationId: "org-1", plan: PLAN });

    expect(comments).toMatchObject({
      indexUid: "comments",
      q: "Pricing changes pricing tiers Anyone discussing a change to our plan prices",
      filter: `${SCOPE} AND smallTalk = false`,
      attributesToSearchOn: ["contentWithoutMarkdown", "assetText"],
      showRankingScore: true,
      rankingScoreThreshold: WATCH_SEARCH_MIN_SCORE,
    });
    expect(posts).toMatchObject({
      indexUid: "posts",
      filter: SCOPE,
      showRankingScore: true,
      rankingScoreThreshold: WATCH_SEARCH_MIN_SCORE,
    });
  });
});

describe("groupWatchHits", () => {
  it("groups hits by conversation, keeps the best score and drops weak hits", () => {
    expect(
      groupWatchHits({
        watchId: "watch-pricing",
        hits: [
          { postId: "post-a", teamId: "circle-a", messageIds: ["m1"], score: 0.7 },
          { postId: "post-b", teamId: "circle-b", messageIds: [], score: 0.6 },
          { postId: "post-a", teamId: "circle-a", messageIds: ["m2"], score: 0.9 },
          { postId: "post-a", teamId: "circle-a", messageIds: ["m1"], score: 0.8 },
          { postId: "post-c", teamId: "circle-a", messageIds: ["m3"], score: 0.2 },
        ],
      }),
    ).toStrictEqual([
      {
        watchId: "watch-pricing",
        postId: "post-a",
        teamId: "circle-a",
        messageIds: ["m1", "m2"],
        searchScore: 0.9,
      },
      {
        watchId: "watch-pricing",
        postId: "post-b",
        teamId: "circle-b",
        messageIds: [],
        searchScore: 0.6,
      },
    ]);
  });
});

describe("searchWatches", () => {
  it.effect("runs one multi search and drops unfiled chat messages", () =>
    Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      yield* meilisearch.setSearchResponses([
        [
          {
            id: "m1",
            teamId: "circle-a",
            postId: "post-a",
            conversationId: "post-a",
            _rankingScore: 0.8,
          },
          { id: "m2", teamId: "circle-a", postId: null, conversationId: null, _rankingScore: 0.95 },
        ],
        [{ id: "post-b", teamId: "circle-b", _rankingScore: 0.7 }],
      ]);

      const candidates = yield* searchWatches({ organizationId: "org-1", plans: [PLAN] });
      const requests = yield* meilisearch.getSearchRequests;

      expect(Array.map(requests, ({ indexUid }) => indexUid)).toStrictEqual(["comments", "posts"]);
      expect(
        Array.map(candidates, ({ postId, messageIds }) => ({ postId, messageIds })),
      ).toStrictEqual([
        { postId: "post-a", messageIds: ["m1"] },
        { postId: "post-b", messageIds: [] },
      ]);
    }).pipe(Effect.provide(MeilisearchTestLayer)),
  );

  it.effect("skips the search when no watch has a window to search", () =>
    Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      expect(yield* searchWatches({ organizationId: "org-1", plans: [] })).toStrictEqual([]);
      expect(yield* meilisearch.getSearchRequests).toStrictEqual([]);
    }).pipe(Effect.provide(MeilisearchTestLayer)),
  );
});
