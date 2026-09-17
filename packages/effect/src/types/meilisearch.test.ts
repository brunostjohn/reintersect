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

  it("matches memory text alone while embedding a coarse kind signal", () => {
    const memories = MEILISEARCH_INDEX_DEFINITIONS.find(
      (definition) => definition.name === "memories",
    );

    if (!memories) throw new Error("Missing memories index definition");

    expect(memories.settings.searchableAttributes).toEqual(["text"]);
    expect(memories.settings.searchableAttributes).not.toContain("kindLabel");
    expect(memories.settings.displayedAttributes).not.toContain("kindLabel");
    expect(memories.embedder.settings.documentTemplate).toContain("doc.kindLabel");
    expect(memories.embedder.settings.documentTemplate).toContain("doc.text");
  });

  it("keeps memory scope out of the vector and hard-filters it instead", () => {
    const memories = MEILISEARCH_INDEX_DEFINITIONS.find(
      (definition) => definition.name === "memories",
    );

    if (!memories) throw new Error("Missing memories index definition");

    expect(memories.embedder.settings.documentTemplate).not.toContain("scopeKey");
    expect(memories.embedder.settings.documentTemplate).not.toContain("memberId");
    expect(memories.embedder.settings.documentTemplate).not.toContain("teamId");
    expect(memories.embedder.settings.documentTemplate).not.toContain("repositoryId");
    expect(memories.settings.filterableAttributes).toContain("status");
    expect(memories.settings.filterableAttributes).toContain("validUntil");
    expect(memories.settings.filterableAttributes).toContain("repositoryId");
    expect(memories.settings.foreignKeys).toStrictEqual([
      { fieldName: "entityIds", foreignIndexUid: "entities" },
    ]);
    expect(memories.settings.filterableAttributes).toContain("entityIds");
    expect(memories.settings.displayedAttributes).not.toContain("entityIds");
    expect(memories.settings.stopWords).toEqual(
      expect.arrayContaining(["who", "where", "is", "the", "my"]),
    );
  });

  it("filters memory salience, entities and last use, and sorts by last use", () => {
    const memories = MEILISEARCH_INDEX_DEFINITIONS.find(
      (definition) => definition.name === "memories",
    );

    if (!memories) throw new Error("Missing memories index definition");

    expect(memories.settings.filterableAttributes).toContain("salience");
    expect(memories.settings.filterableAttributes).toContain("entities");
    expect(memories.settings.filterableAttributes).toContain("lastUsedAt");
    expect(memories.settings.sortableAttributes).toContain("lastUsedAt");
  });

  it("returns salience, entities and the usage counters to retrieval", () => {
    const memories = MEILISEARCH_INDEX_DEFINITIONS.find(
      (definition) => definition.name === "memories",
    );

    if (!memories) throw new Error("Missing memories index definition");

    expect(memories.settings.displayedAttributes).toContain("salience");
    expect(memories.settings.displayedAttributes).toContain("entities");
    expect(memories.settings.displayedAttributes).toContain("lastUsedAt");
    expect(memories.settings.displayedAttributes).toContain("useCount");
  });

  it("keeps entities and usage out of the memory vector", () => {
    const memories = MEILISEARCH_INDEX_DEFINITIONS.find(
      (definition) => definition.name === "memories",
    );

    if (!memories) throw new Error("Missing memories index definition");

    expect(memories.settings.searchableAttributes).not.toContain("entities");
    expect(memories.embedder.settings.documentTemplate).not.toContain("entities");
    expect(memories.embedder.settings.documentTemplate).not.toContain("salience");
    expect(memories.embedder.settings.documentTemplate).not.toContain("lastUsedAt");
    expect(memories.embedder.settings.documentTemplate).not.toContain("useCount");
  });
});
