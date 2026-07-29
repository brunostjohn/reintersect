import { describe, expect, it } from "vitest";
import { MEILISEARCH_INDEX_DEFINITIONS } from "./meilisearch";

describe("Meilisearch index definitions", () => {
  it("carries deactivated member status for search consumers", () => {
    const members = MEILISEARCH_INDEX_DEFINITIONS.find(
      (definition) => definition.name === "members",
    );

    if (!members) throw new Error("Missing members index definition");

    expect(members.settings.filterableAttributes).toContain("deactivated");
  });

  it("hydrates post relationships while retaining searchable author text", () => {
    const posts = MEILISEARCH_INDEX_DEFINITIONS.find((definition) => definition.name === "posts");

    if (!posts) throw new Error("Missing posts index definition");

    expect(posts.settings.foreignKeys).toEqual([
      { fieldName: "author", foreignIndexUid: "members" },
      { fieldName: "circle", foreignIndexUid: "circles" },
    ]);
    expect(posts.settings.searchableAttributes).toContain("authorName");
    expect(posts.settings.displayedAttributes).not.toContain("authorName");
    expect(posts.settings.displayedAttributes).not.toContain("teamName");
    expect(posts.embedder.settings.documentTemplate).toContain("summaryWithoutMarkdown");
    expect(posts.embedder.settings.documentTemplate).toContain("contentWithoutMarkdown");
    expect(posts.embedder.settings.documentTemplate).toContain("truncatewords: 200");
    expect(posts.embedder.settings.documentTemplate).not.toContain("authorName");
  });

  it("hydrates every comment relationship", () => {
    const comments = MEILISEARCH_INDEX_DEFINITIONS.find(
      (definition) => definition.name === "comments",
    );

    if (!comments) throw new Error("Missing comments index definition");

    expect(comments.settings.foreignKeys).toEqual([
      { fieldName: "author", foreignIndexUid: "members" },
      { fieldName: "circle", foreignIndexUid: "circles" },
      { fieldName: "post", foreignIndexUid: "posts" },
    ]);
    expect(comments.embedder.settings.documentTemplate).toContain("contentWithoutMarkdown");
    expect(comments.embedder.settings.documentTemplate).not.toContain("contentMarkdown");
  });
});
