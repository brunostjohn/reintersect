import { describe, expect, it } from "vitest";
import {
  buildMentionQueries,
  buildPaletteQueries,
  PALETTE_RANKING_SCORE_THRESHOLD,
} from "./meiliQueries";

const base = {
  q: "launch",
  showRankingScore: true,
  rankingScoreThreshold: PALETTE_RANKING_SCORE_THRESHOLD,
};

const ASSET_FIELDS = [
  "id",
  "orgId",
  "kind",
  "fileName",
  "mimeType",
  "fileSize",
  "caption",
  "source",
  "teamId",
  "postId",
  "commentId",
  "commentParentId",
  "conversationId",
  "ownerMemberId",
  "sharedWithMembers",
  "sharedWithCircles",
  "authorMemberId",
  "createdAt",
  "thumbnailUrl",
];

const keywordPayloads = {
  posts: { ...base, indexUid: "posts", showMatchesPosition: true },
  comments: {
    ...base,
    indexUid: "comments",
    attributesToCrop: ["contentWithoutMarkdown"],
    cropLength: 40,
    showMatchesPosition: true,
    federationOptions: { weight: 0.9 },
  },
  members: {
    ...base,
    indexUid: "members",
    filter: "deactivated = false",
    federationOptions: { weight: 1.2 },
  },
  circles: { ...base, indexUid: "circles" },
  decisions: {
    ...base,
    indexUid: "decisions",
    attributesToCrop: ["summary", "context"],
    cropLength: 40,
    showMatchesPosition: true,
  },
  assets: {
    ...base,
    indexUid: "assets",
    attributesToRetrieve: ASSET_FIELDS,
    attributesToCrop: ["caption", "extractedText"],
    cropLength: 40,
    showMatchesPosition: true,
  },
};

describe("buildPaletteQueries", () => {
  it("builds every index for everything without hybrid on the local runtime", () => {
    const queries = buildPaletteQueries({
      query: "launch",
      category: "everything",
      mode: "hybrid",
      localRuntime: true,
    });

    expect(queries).toEqual([
      keywordPayloads.posts,
      keywordPayloads.comments,
      keywordPayloads.members,
      keywordPayloads.circles,
      keywordPayloads.decisions,
      keywordPayloads.assets,
    ]);
    expect(queries.every((query) => !("hybrid" in query))).toBe(true);
  });

  it("uses a zero semantic ratio for keyword mode", () => {
    expect(
      buildPaletteQueries({
        query: "launch",
        category: "conversations",
        mode: "keyword",
        localRuntime: false,
      }),
    ).toEqual([
      { ...keywordPayloads.posts, hybrid: { embedder: "posts-text", semanticRatio: 0 } },
      { ...keywordPayloads.comments, hybrid: { embedder: "comments-text", semanticRatio: 0 } },
    ]);
  });

  it("uses a half semantic ratio for hybrid mode", () => {
    expect(
      buildPaletteQueries({
        query: "launch",
        category: "everything",
        mode: "hybrid",
        localRuntime: false,
      }).map((query) => query.hybrid),
    ).toEqual([
      { embedder: "posts-text", semanticRatio: 0.5 },
      { embedder: "comments-text", semanticRatio: 0.5 },
      { embedder: "members-text", semanticRatio: 0.5 },
      { embedder: "circles-text", semanticRatio: 0.5 },
      { embedder: "decisions-text", semanticRatio: 0.5 },
      { embedder: "assets-multimodal", semanticRatio: 0.5 },
    ]);
  });

  it.each([
    ["people", [keywordPayloads.members]],
    ["circles", [keywordPayloads.circles]],
    ["decisions", [keywordPayloads.decisions]],
    ["files", [keywordPayloads.assets]],
    ["agentChats", []],
  ] as const)("builds the %s category", (category, expected) => {
    expect(
      buildPaletteQueries({ query: "launch", category, mode: "keyword", localRuntime: true }),
    ).toEqual(expected);
  });
});

describe("buildMentionQueries", () => {
  const person = {
    indexUid: "members",
    q: "ada",
    attributesToSearchOn: ["name", "firstName", "lastName", "subtitle"],
    rankingScoreThreshold: 0.2,
    federationOptions: { weight: 2 },
    filter: "deactivated = false",
  };
  const circle = {
    indexUid: "circles",
    q: "ada",
    attributesToSearchOn: ["name", "slug"],
    rankingScoreThreshold: 0.2,
  };
  const post = {
    indexUid: "posts",
    q: "ada",
    attributesToSearchOn: [
      "titleWithoutMarkdown",
      "authorName",
      "betterTitle",
      "summaryWithoutMarkdown",
    ],
    rankingScoreThreshold: 0.2,
  };

  it("queries every mentionable type without hybrid when no types are given", () => {
    const queries = buildMentionQueries({ query: "ada", types: [] });

    expect(queries).toEqual([person, circle, post]);
    expect(queries.every((query) => !("hybrid" in query))).toBe(true);
  });

  it("narrows to the requested types", () => {
    expect(buildMentionQueries({ query: "ada", types: ["post", "person"] })).toEqual([
      post,
      person,
    ]);
  });
});
