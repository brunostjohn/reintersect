import type { Hit } from "meilisearch";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMentionSearch } from "./searchMentions";

const { multiSearch } = vi.hoisted(() => ({
  multiSearch: vi.fn((): Promise<{ hits: Hit[] }> => Promise.resolve({ hits: [] })),
}));

vi.mock("meilisearch", () => ({
  Meilisearch: vi.fn(function Meilisearch() {
    return { multiSearch };
  }),
}));

vi.mock("$lib/constants", () => ({
  localRuntime: false,
  MEILISEARCH_URL: "https://search.example.com",
}));

beforeEach(() => {
  multiSearch.mockClear();
});

describe("createMentionSearch", () => {
  it("configures authenticated low-semantic search for every mention type", async () => {
    const search = createMentionSearch({
      memberId: "member-1",
      meilisearchToken: "tenant-token",
      userId: "user-1",
    });

    await search("Ada");

    expect(multiSearch).toHaveBeenCalledWith(
      {
        federation: { limit: 20 },
        queries: [
          {
            attributesToSearchOn: ["name", "firstName", "lastName", "subtitle"],
            indexUid: "members",
            q: "Ada",
            filter: "deactivated = false",
            hybrid: {
              embedder: "members-openai",
              semanticRatio: 0.2,
            },
            rankingScoreThreshold: 0.2,
          },
          {
            attributesToSearchOn: ["name", "slug"],
            hybrid: {
              embedder: "circles-openai",
              semanticRatio: 0.2,
            },
            indexUid: "circles",
            q: "Ada",
            rankingScoreThreshold: 0.2,
          },
          {
            attributesToSearchOn: [
              "titleWithoutMarkdown",
              "authorName",
              "betterTitle",
              "summaryWithoutMarkdown",
            ],
            hybrid: {
              embedder: "posts-openai",
              semanticRatio: 0.2,
            },
            indexUid: "posts",
            q: "Ada",
            rankingScoreThreshold: 0.2,
          },
        ],
      },
      {
        headers: { "X-MS-USER-ID": "user-1" },
        signal: undefined,
      },
    );
  });

  it("promotes exact and prefix labels while preserving Meilisearch order within each tier", async () => {
    multiSearch.mockResolvedValueOnce({
      hits: [
        {
          _federation: { indexUid: "members", queriesPosition: 0, weightedRankingScore: 0.5 },
          id: "other",
          name: "X Ada",
        },
        {
          _federation: { indexUid: "members", queriesPosition: 0, weightedRankingScore: 0.8 },
          id: "prefix-1",
          name: "Adaline",
        },
        {
          _federation: { indexUid: "members", queriesPosition: 0, weightedRankingScore: 1 },
          id: "exact",
          name: "Ada",
        },
        {
          _federation: { indexUid: "members", queriesPosition: 0, weightedRankingScore: 0.7 },
          id: "prefix-2",
          name: "Adam",
        },
      ],
    });
    const search = createMentionSearch({
      memberId: "member-1",
      meilisearchToken: "tenant-token",
      userId: "user-1",
    });

    const results = await search("Ada");

    expect(results.map(({ id }) => id)).toEqual(["exact", "prefix-1", "prefix-2", "other"]);
  });

  it("does not search without an authenticated user ID", async () => {
    const search = createMentionSearch({
      memberId: "member-1",
      meilisearchToken: "tenant-token",
      userId: undefined,
    });

    await expect(search("Ada")).resolves.toEqual([]);
    expect(multiSearch).not.toHaveBeenCalled();
  });
});
