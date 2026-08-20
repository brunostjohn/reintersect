import { describe, expect, it } from "vitest";
import { buildSearchQueries } from "#services/reintersectSearch/queries";

describe("buildSearchQueries", () => {
  it("searches every requested kind within the authorized workspace and circles", () => {
    const queries = buildSearchQueries({
      circleIds: ["circle-1", "circle-2"],
      keywordOnly: false,
      kinds: ["conversation", "reply", "decision", "circle", "person"],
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
          hybrid: { embedder: "posts-openai", semanticRatio: 0.5 },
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
});
