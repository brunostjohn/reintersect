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

  it("keeps decision text keyword-searchable on posts without embedding the whole record", () => {
    const posts = MEILISEARCH_INDEX_DEFINITIONS.find((definition) => definition.name === "posts");

    if (!posts) throw new Error("Missing posts index definition");

    expect(posts.settings.searchableAttributes).toContain("decisionTitle");
    expect(posts.settings.searchableAttributes).toContain("decisionDocumentText");
    expect(posts.settings.displayedAttributes).toContain("decisionDocumentText");
    expect(posts.embedder.settings.documentTemplate).toContain("decisionTitle");
    expect(posts.embedder.settings.documentTemplate).not.toContain("decisionDocumentText");
  });

  it("ranks decision prose from title to context and hydrates its conversation", () => {
    const decisions = MEILISEARCH_INDEX_DEFINITIONS.find(
      (definition) => definition.name === "decisions",
    );

    if (!decisions) throw new Error("Missing decisions index definition");

    expect(decisions.settings.searchableAttributes).toEqual([
      "title",
      "summary",
      "entityNames",
      "context",
    ]);
    expect(decisions.settings.filterableAttributes).toEqual([
      "id",
      "orgId",
      "teamId",
      "postId",
      "decidedAt",
    ]);
    expect(decisions.settings.sortableAttributes).toEqual(["decidedAt"]);
    expect(decisions.settings.foreignKeys).toEqual([
      { fieldName: "author", foreignIndexUid: "members" },
      { fieldName: "circle", foreignIndexUid: "circles" },
      { fieldName: "post", foreignIndexUid: "posts" },
    ]);
    expect(decisions.embedder.settings.documentTemplate).toContain("doc.summary");
    expect(decisions.embedder.settings.documentTemplate).toContain("doc.context");
    expect(decisions.embedder.settings.documentTemplate).not.toContain("truncatewords");
    expect(decisions.settings.displayedAttributes).not.toContain("documentText");
    expect(decisions.settings.searchableAttributes).not.toContain("documentText");
  });

  it("matches decision entity names above incidental context without returning or embedding them", () => {
    const decisions = MEILISEARCH_INDEX_DEFINITIONS.find(
      (definition) => definition.name === "decisions",
    );

    if (!decisions) throw new Error("Missing decisions index definition");

    const searchable = decisions.settings.searchableAttributes;

    expect(searchable.indexOf("entityNames")).toBeLessThan(searchable.indexOf("context"));
    expect(searchable.indexOf("entityNames")).toBeGreaterThan(searchable.indexOf("summary"));
    expect(decisions.settings.filterableAttributes).not.toContain("entityNames");
    expect(decisions.settings.sortableAttributes).not.toContain("entityNames");
    expect(decisions.settings.displayedAttributes).not.toContain("entityNames");
    expect(decisions.embedder.settings.documentTemplate).not.toContain("entityNames");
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
