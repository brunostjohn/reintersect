import { describe, expect, it } from "vitest";
import { buildSearchQueries } from "#services/reintersectSearch/queries";

describe("buildSearchQueries", () => {
  it("searches every requested kind within the authorized workspace and circles", () => {
    const queries = buildSearchQueries({
      circleIds: ["circle-1", "circle-2"],
      keywordOnly: false,
      kinds: ["conversation", "reply", "decision", "circle", "person"],
      memberId: "member-1",
      orgId: "org-1",
      query: "launch plan",
    });

    expect(queries.map(({ indexUid }) => indexUid)).toEqual([
      "posts",
      "comments",
      "decisions",
      "circles",
      "members",
    ]);
    expect(queries).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          indexUid: "posts",
          filter: 'orgId = "org-1" AND teamId IN ["circle-1","circle-2"]',
          hybrid: { embedder: "posts-text", semanticRatio: 0.5 },
        }),
        expect.objectContaining({
          indexUid: "circles",
          filter: 'orgId = "org-1" AND id IN ["circle-1","circle-2"]',
        }),
        expect.objectContaining({
          indexUid: "members",
          filter: 'orgId = "org-1" AND deactivated = false',
        }),
      ]),
    );
  });

  it("keeps workspace people searchable when no circles are accessible", () => {
    const queries = buildSearchQueries({
      circleIds: [],
      keywordOnly: true,
      kinds: ["conversation", "circle", "person"],
      memberId: "member-1",
      orgId: "org-1",
      query: "Ada",
    });

    expect(queries).toEqual([
      expect.objectContaining({
        indexUid: "members",
        filter: 'orgId = "org-1" AND deactivated = false',
      }),
    ]);
    expect(queries[0]).not.toHaveProperty("hybrid");
  });

  it("searches files a member can reach through a circle, ownership, or a share", () => {
    const [query] = buildSearchQueries({
      circleIds: ["circle-1", "circle-2"],
      keywordOnly: false,
      kinds: ["file"],
      memberId: "member-1",
      orgId: "org-1",
      query: "whiteboard sketch",
    });

    expect(query).toEqual({
      indexUid: "assets",
      q: "whiteboard sketch",
      filter:
        'orgId = "org-1" AND (teamId IN ["circle-1","circle-2"] OR sharedWithCircles IN ["circle-1","circle-2"] OR ownerMemberId = "member-1" OR sharedWithMembers = "member-1")',
      rankingScoreThreshold: 0.1,
      attributesToCrop: ["caption", "ocrText", "extractedText"],
      cropLength: 80,
      attributesToRetrieve: [
        "caption",
        "commentId",
        "conversationId",
        "createdAt",
        "fileName",
        "id",
        "kind",
        "mimeType",
        "postId",
        "source",
        "teamId",
      ],
      hybrid: { embedder: "assets-multimodal", semanticRatio: 0.5 },
    });
    expect(query?.attributesToRetrieve).not.toContain("ocrText");
    expect(query?.attributesToRetrieve).not.toContain("extractedText");
    expect(query?.attributesToRetrieve).not.toContain("embeddingText");
  });

  it("keeps a member's own and shared agent chat files searchable without circles", () => {
    const queries = buildSearchQueries({
      circleIds: [],
      keywordOnly: true,
      kinds: ["file", "conversation"],
      memberId: "member-1",
      orgId: "org-1",
      query: "receipt",
    });

    expect(queries).toEqual([
      expect.objectContaining({
        indexUid: "assets",
        filter:
          'orgId = "org-1" AND (ownerMemberId = "member-1" OR sharedWithMembers = "member-1")',
      }),
    ]);
    expect(queries[0]).not.toHaveProperty("hybrid");
  });
});
