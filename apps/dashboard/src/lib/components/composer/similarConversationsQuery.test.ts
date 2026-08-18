import { Schema } from "effect";
import { describe, expect, it } from "vitest";
import {
  buildSimilarConversationQueries,
  CROSS_CIRCLE_WEIGHT,
  getSimilarQueryText,
  SIMILAR_CONVERSATIONS_LIMIT,
  SIMILAR_LOCAL_RANKING_SCORE_THRESHOLD,
  SIMILAR_QUERY_DEBOUNCE_MS,
  SIMILAR_RANKING_SCORE_THRESHOLD,
  SIMILAR_SEMANTIC_RATIO,
  SimilarConversationHitSchema,
} from "./similarConversationsQuery";

describe("SimilarConversationHitSchema", () => {
  const isSimilarConversationHit = Schema.is(SimilarConversationHitSchema);

  it("accepts the fields rendered and tracked by the composer", () => {
    expect(
      isSimilarConversationHit({
        id: "post_1",
        betterTitle: "A better title",
        _rankingScore: 0.9,
        circle: { emoji: "💬", id: "circle_1", name: "Product", slug: "product" },
        titleWithoutMarkdown: "Original title",
        _federation: {
          indexUid: "posts",
          queriesPosition: 0,
          weightedRankingScore: 0.84,
        },
      }),
    ).toBe(true);
  });

  it("rejects an unhydrated circle reference", () => {
    expect(
      isSimilarConversationHit({
        id: "post_1",
        betterTitle: "A better title",
        circle: "circle_1",
        titleWithoutMarkdown: "Original title",
      }),
    ).toBe(false);
  });
});

describe("getSimilarQueryText", () => {
  it("returns null until the title has three words", () => {
    expect(getSimilarQueryText({ title: "", content: "plenty of body text" })).toBeNull();
    expect(getSimilarQueryText({ title: "deploy", content: "" })).toBeNull();
    expect(getSimilarQueryText({ title: "deploy failing", content: "" })).toBeNull();
    expect(getSimilarQueryText({ title: "deploy is failing", content: "" })).toBe(
      "deploy is failing",
    );
  });

  it("collapses whitespace in the title and content", () => {
    expect(getSimilarQueryText({ title: "  deploy \n is   failing ", content: " on\tmain " })).toBe(
      "deploy is failing on main",
    );
  });

  it("does not count whitespace runs as words", () => {
    expect(getSimilarQueryText({ title: "  deploy   failing  ", content: "body" })).toBeNull();
  });

  it("truncates content to its budget", () => {
    const content = "b".repeat(400);
    const result = getSimilarQueryText({ title: "deploy is failing", content });

    expect(result).toBe(`deploy is failing ${"b".repeat(200)}`);
  });

  it("caps the combined query length", () => {
    const title = `deploy is failing ${"t".repeat(600)}`;
    const result = getSimilarQueryText({ title, content: "body" });

    expect(result).toHaveLength(500);
  });
});

describe("buildSimilarConversationQueries", () => {
  const baseOptions = {
    queryText: "deploy is failing",
    teamId: "team_1",
    localRuntime: false,
  };

  it("uses responsive composer limits for large-model recommendations", () => {
    expect(SIMILAR_CONVERSATIONS_LIMIT).toBe(3);
    expect(SIMILAR_QUERY_DEBOUNCE_MS).toBe(1000);
    expect(SIMILAR_RANKING_SCORE_THRESHOLD).toBe(0.45);
  });

  it("builds one unfiltered query when no circle is selected", () => {
    const queries = buildSimilarConversationQueries({ ...baseOptions, teamId: undefined });

    expect(queries).toHaveLength(1);
    expect(queries[0]).toMatchObject({
      indexUid: "posts",
      q: "deploy is failing",
      rankingScoreThreshold: SIMILAR_RANKING_SCORE_THRESHOLD,
      showRankingScore: true,
    });
    expect(queries[0].filter).toBeUndefined();
    expect(queries[0].federationOptions).toBeUndefined();
  });

  it("splits into weighted same-circle and cross-circle queries", () => {
    const queries = buildSimilarConversationQueries(baseOptions);

    expect(queries).toHaveLength(2);
    expect(queries[0]).toMatchObject({
      filter: 'teamId = "team_1"',
      federationOptions: { weight: 1 },
    });
    expect(queries[1]).toMatchObject({
      filter: 'teamId != "team_1"',
      federationOptions: { weight: CROSS_CIRCLE_WEIGHT },
    });
  });

  it("uses hybrid semantic search outside local runtimes only", () => {
    const [deployed] = buildSimilarConversationQueries(baseOptions);
    const [local] = buildSimilarConversationQueries({ ...baseOptions, localRuntime: true });

    expect(deployed.hybrid).toEqual({
      embedder: "posts-openai",
      semanticRatio: SIMILAR_SEMANTIC_RATIO,
    });
    expect(local.hybrid).toBeUndefined();
  });

  it("lowers the score threshold for keyword-only local search", () => {
    const [deployed] = buildSimilarConversationQueries(baseOptions);
    const [local] = buildSimilarConversationQueries({ ...baseOptions, localRuntime: true });

    expect(deployed.rankingScoreThreshold).toBe(SIMILAR_RANKING_SCORE_THRESHOLD);
    expect(local.rankingScoreThreshold).toBe(SIMILAR_LOCAL_RANKING_SCORE_THRESHOLD);
  });

  it("never keyword-searches the author name", () => {
    for (const query of buildSimilarConversationQueries(baseOptions)) {
      expect(query.attributesToSearchOn).not.toContain("authorName");
      expect(query.attributesToSearchOn).toContain("titleWithoutMarkdown");
    }
  });
});
