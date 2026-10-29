import { Option, Schema } from "effect";
import { describe, expect, it } from "vitest";
import {
  type AssetPartsIndexDocument,
  AssetPartsIndexDocumentSchema,
  callChatMessageId,
  MEILISEARCH_INDEX_DEFINITIONS,
  type MeiliIndexName,
} from "./meilisearch";

const DOCUMENT_PREFIX = "Represent the document for retrieval: ";

const textDocumentTemplate = (name: MeiliIndexName) => {
  const definition = MEILISEARCH_INDEX_DEFINITIONS.find((candidate) => candidate.name === name);
  const fragment = definition?.embedder.settings.indexingFragments.text?.value;

  if (typeof fragment !== "string") {
    throw new Error(`Missing ${name} text embedder`);
  }

  return fragment;
};

describe("Meilisearch index definitions", () => {
  it("lets every index filter by document id so syncs can delete stale documents", () => {
    const missing = MEILISEARCH_INDEX_DEFINITIONS.filter(
      (definition) => !definition.settings.filterableAttributes.includes("id"),
    ).map(({ name }) => name);

    expect(missing).toEqual([]);
  });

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
    expect(posts.settings.displayedAttributes).toContain("authorName");
    expect(posts.settings.displayedAttributes).not.toContain("teamName");
    expect(textDocumentTemplate("posts")).toBe(
      `${DOCUMENT_PREFIX}A conversation titled {{doc.titleWithoutMarkdown}}.{% if doc.summaryWithoutMarkdown %} Summary: {{doc.summaryWithoutMarkdown | truncatewords: 150}}.{% endif %}{% if doc.decisionTitle %} Decision: {{doc.decisionTitle}}.{% endif %} Content: {{doc.contentWithoutMarkdown | truncatewords: 200}}`,
    );
    expect(textDocumentTemplate("posts")).toContain("summaryWithoutMarkdown");
    expect(textDocumentTemplate("posts")).toContain("contentWithoutMarkdown");
    expect(textDocumentTemplate("posts")).toContain("truncatewords: 200");
    expect(textDocumentTemplate("posts")).not.toContain("authorName");
  });

  it("keeps decision text keyword-searchable on posts without embedding the whole record", () => {
    const posts = MEILISEARCH_INDEX_DEFINITIONS.find((definition) => definition.name === "posts");

    if (!posts) throw new Error("Missing posts index definition");

    expect(posts.settings.searchableAttributes).toContain("decisionTitle");
    expect(posts.settings.searchableAttributes).toContain("decisionDocumentText");
    expect(posts.settings.displayedAttributes).toContain("decisionDocumentText");
    expect(textDocumentTemplate("posts")).toContain("decisionTitle");
    expect(textDocumentTemplate("posts")).not.toContain("decisionDocumentText");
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
    expect(textDocumentTemplate("decisions")).toContain("doc.summary");
    expect(textDocumentTemplate("decisions")).toContain("doc.context");
    expect(textDocumentTemplate("decisions")).toContain("doc.summary | truncatewords: 250");
    expect(textDocumentTemplate("decisions")).toContain("doc.context | truncatewords: 300");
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
    expect(textDocumentTemplate("decisions")).not.toContain("entityNames");
  });

  it("prefixes every text index document and query for Voyage retrieval", () => {
    for (const definition of MEILISEARCH_INDEX_DEFINITIONS) {
      if (definition.name === "assets" || definition.name === "links") continue;

      expect(textDocumentTemplate(definition.name).startsWith(DOCUMENT_PREFIX)).toBe(true);
      expect(definition.embedder.settings.searchFragments.text?.value).toBe(
        "Represent the query for retrieving supporting documents: {{q}}",
      );
      expect(definition.embedder.settings.request).toEqual({
        input: ["{{fragment}}", "{{..}}"],
        model: "voyage-4-large",
        output_dimension: 1024,
      });
    }
  });

  it.each(["comments", "agentMessages", "directMessages", "agentConversations"] as const)(
    "matches %s file markers last without returning or embedding them",
    (name) => {
      const definition = MEILISEARCH_INDEX_DEFINITIONS.find((candidate) => candidate.name === name);

      if (!definition) throw new Error(`Missing ${name} index definition`);

      expect(definition.settings.searchableAttributes.at(-1)).toBe("assetText");
      expect(definition.settings.displayedAttributes).not.toContain("assetText");
      expect(definition.settings.filterableAttributes).not.toContain("assetText");
      expect(definition.settings.sortableAttributes).not.toContain("assetText");
      expect(textDocumentTemplate(name)).not.toContain("assetText");
    },
  );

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
    expect(textDocumentTemplate("comments")).toContain("contentWithoutMarkdown");
    expect(textDocumentTemplate("comments")).not.toContain("contentMarkdown");
  });

  it("matches memory text alone while embedding a coarse kind signal", () => {
    const memories = MEILISEARCH_INDEX_DEFINITIONS.find(
      (definition) => definition.name === "memories",
    );

    if (!memories) throw new Error("Missing memories index definition");

    expect(memories.settings.searchableAttributes).toEqual(["text"]);
    expect(memories.settings.searchableAttributes).not.toContain("kindLabel");
    expect(memories.settings.displayedAttributes).not.toContain("kindLabel");
    expect(textDocumentTemplate("memories")).toContain("doc.kindLabel");
    expect(textDocumentTemplate("memories")).toContain("doc.text");
  });

  it("keeps memory scope out of the vector and hard-filters it instead", () => {
    const memories = MEILISEARCH_INDEX_DEFINITIONS.find(
      (definition) => definition.name === "memories",
    );

    if (!memories) throw new Error("Missing memories index definition");

    expect(textDocumentTemplate("memories")).not.toContain("scopeKey");
    expect(textDocumentTemplate("memories")).not.toContain("memberId");
    expect(textDocumentTemplate("memories")).not.toContain("teamId");
    expect(textDocumentTemplate("memories")).not.toContain("repositoryId");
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
    expect(textDocumentTemplate("memories")).not.toContain("entities");
    expect(textDocumentTemplate("memories")).not.toContain("salience");
    expect(textDocumentTemplate("memories")).not.toContain("lastUsedAt");
    expect(textDocumentTemplate("memories")).not.toContain("useCount");
  });

  it("filters agent messages by readership without returning or embedding it", () => {
    const agentMessages = MEILISEARCH_INDEX_DEFINITIONS.find(
      (definition) => definition.name === "agentMessages",
    );

    if (!agentMessages) throw new Error("Missing agentMessages index definition");

    expect(agentMessages.settings.filterableAttributes).toContain("memberIds");
    expect(agentMessages.settings.filterableAttributes).toContain("circleIds");
    expect(agentMessages.settings.displayedAttributes).not.toContain("memberIds");
    expect(agentMessages.settings.displayedAttributes).not.toContain("circleIds");
    expect(agentMessages.settings.searchableAttributes).toEqual(["text", "title", "assetText"]);
    expect(textDocumentTemplate("agentMessages")).not.toContain("memberIds");
    expect(textDocumentTemplate("agentMessages")).not.toContain("circleIds");
    expect(textDocumentTemplate("agentMessages")).toContain("truncatewords: 120");
    expect(agentMessages.settings.foreignKeys).toBeUndefined();
  });

  it("filters direct messages by participant without returning or embedding the participants", () => {
    const directMessages = MEILISEARCH_INDEX_DEFINITIONS.find(
      (definition) => definition.name === "directMessages",
    );

    if (!directMessages) throw new Error("Missing directMessages index definition");

    expect(directMessages.settings.filterableAttributes).toContain("participantMemberIds");
    expect(directMessages.settings.displayedAttributes).not.toContain("participantMemberIds");
    expect(directMessages.settings.searchableAttributes).toEqual([
      "text",
      "authorName",
      "assetText",
    ]);
    expect(textDocumentTemplate("directMessages")).not.toContain("participantMemberIds");
    expect(textDocumentTemplate("directMessages")).toContain("truncatewords: 120");
    expect(directMessages.settings.foreignKeys).toBeUndefined();
  });

  it("scopes imported chat messages by circle and provider and embeds channel, author and thread text", () => {
    const importedMessages = MEILISEARCH_INDEX_DEFINITIONS.find(
      (definition) => definition.name === "importedMessages",
    );

    if (!importedMessages) throw new Error("Missing importedMessages index definition");

    expect(importedMessages.settings.filterableAttributes).toEqual(
      expect.arrayContaining(["orgId", "teamId", "kind", "importId", "provider"]),
    );
    expect(importedMessages.settings.displayedAttributes).toContain("provider");
    expect(importedMessages.settings.sortableAttributes).toEqual(["createdAt"]);
    expect(importedMessages.settings.searchableAttributes).toEqual([
      "text",
      "threadText",
      "authorName",
      "sourceChannelName",
    ]);
    expect(importedMessages.settings.foreignKeys).toEqual([
      { fieldName: "circle", foreignIndexUid: "circles" },
    ]);
    expect(textDocumentTemplate("importedMessages")).toMatch(new RegExp(`^${DOCUMENT_PREFIX}`));
    expect(textDocumentTemplate("importedMessages")).toContain("{{doc.sourceChannelName}}");
    expect(textDocumentTemplate("importedMessages")).toContain("{{doc.authorName}}");
    expect(textDocumentTemplate("importedMessages")).toContain("doc.threadText");
    expect(textDocumentTemplate("importedMessages")).toContain('doc.provider == "discord"');
  });

  it("scopes call documents by circle and embeds who said what on which call", () => {
    const calls = MEILISEARCH_INDEX_DEFINITIONS.find((definition) => definition.name === "calls");

    if (!calls) throw new Error("Missing calls index definition");

    expect(calls.settings.filterableAttributes).toEqual(
      expect.arrayContaining([
        "orgId",
        "circleIds",
        "kind",
        "callId",
        "postId",
        "speakerMemberId",
        "summaryKind",
        "createdAt",
      ]),
    );
    expect(calls.settings.sortableAttributes).toEqual(["createdAt"]);
    expect(calls.settings.searchableAttributes).toEqual(["text", "speakerName", "title"]);
    expect(calls.settings.displayedAttributes).not.toContain("circleIds");
    expect(textDocumentTemplate("calls")).toMatch(new RegExp(`^${DOCUMENT_PREFIX}`));
    expect(textDocumentTemplate("calls")).toContain("{{doc.speakerName}}");
    expect(textDocumentTemplate("calls")).toContain("{{doc.title}}");
    expect(textDocumentTemplate("calls")).not.toContain("circleIds");
  });

  it("keeps app object readership filterable but never displayed or embedded", () => {
    const appObjects = MEILISEARCH_INDEX_DEFINITIONS.find(
      (definition) => definition.name === "appObjects",
    );

    if (!appObjects) throw new Error("Missing appObjects index definition");

    expect(appObjects.settings.filterableAttributes).toEqual(
      expect.arrayContaining([
        "orgId",
        "appId",
        "installId",
        "installKind",
        "devMemberId",
        "visibility",
        "circleIds",
      ]),
    );
    expect(appObjects.settings.searchableAttributes).toEqual(["title", "subtitle", "body"]);
    expect(appObjects.settings.displayedAttributes).not.toContain("circleIds");
    expect(appObjects.settings.displayedAttributes).not.toContain("devMemberId");
    expect(appObjects.settings.foreignKeys).toBeUndefined();
    expect(textDocumentTemplate("appObjects")).toMatch(new RegExp(`^${DOCUMENT_PREFIX}`));
    expect(textDocumentTemplate("appObjects")).toContain("{{doc.title}}");
    expect(textDocumentTemplate("appObjects")).not.toContain("circleIds");
  });

  it("keeps agent conversation readership filterable but never displayed or embedded", () => {
    const agentConversations = MEILISEARCH_INDEX_DEFINITIONS.find(
      (definition) => definition.name === "agentConversations",
    );

    if (!agentConversations) throw new Error("Missing agentConversations index definition");

    expect(agentConversations.settings.filterableAttributes).toContain("memberIds");
    expect(agentConversations.settings.filterableAttributes).toContain("circleIds");
    expect(agentConversations.settings.displayedAttributes).not.toContain("memberIds");
    expect(agentConversations.settings.displayedAttributes).not.toContain("circleIds");
    expect(agentConversations.settings.searchableAttributes).toEqual([
      "title",
      "summary",
      "assetText",
    ]);
    expect(agentConversations.settings.foreignKeys).toEqual([
      { fieldName: "messageIds", foreignIndexUid: "agentMessages" },
    ]);
    expect(textDocumentTemplate("agentConversations")).not.toContain("memberIds");
    expect(textDocumentTemplate("agentConversations")).not.toContain("circleIds");
    expect(textDocumentTemplate("agentConversations")).toContain("truncatewords: 120");
  });

  it("filters links by readership and embeds their text and thumbnail without returning either", () => {
    const links = MEILISEARCH_INDEX_DEFINITIONS.find((definition) => definition.name === "links");

    if (!links) throw new Error("Missing links index definition");

    const fragments = links.embedder.settings.indexingFragments;

    expect(links.settings.filterableAttributes).toEqual([
      "id",
      "orgId",
      "dedupeKey",
      "host",
      "memberIds",
      "circleIds",
      "sharedByMemberIds",
      "lastSharedAt",
    ]);
    expect(links.settings.distinctAttribute).toBe("dedupeKey");
    expect(links.settings.displayedAttributes).not.toContain("dedupeKey");
    expect(links.settings.searchableAttributes).toEqual([
      "title",
      "siteName",
      "host",
      "description",
      "excerpt",
    ]);
    expect(links.settings.sortableAttributes).toEqual(["lastSharedAt"]);
    expect(links.settings.displayedAttributes).not.toContain("memberIds");
    expect(links.settings.displayedAttributes).not.toContain("circleIds");
    expect(links.settings.displayedAttributes).not.toContain("embeddingText");
    expect(links.settings.displayedAttributes).toContain("thumbnailUrl");
    expect(links.embedder.settings.request).toEqual({
      inputs: ["{{fragment}}", "{{..}}"],
      model: "voyage-multimodal-3.5",
      output_dimension: 1024,
    });
    expect(fragments.text?.value).toEqual({
      content: [{ type: "text", text: "{{doc.embeddingText | truncatewords: 250}}" }],
    });
    expect(fragments.image?.value).toEqual({
      content: [{ type: "image_url", image_url: "{{doc.thumbnailUrl}}" }],
    });
  });

  it("searches asset summaries and returns both summary lengths", () => {
    const assets = MEILISEARCH_INDEX_DEFINITIONS.find((definition) => definition.name === "assets");

    if (!assets) throw new Error("Missing assets index definition");

    expect(assets.settings.searchableAttributes).toEqual([
      "fileName",
      "caption",
      "summaryShort",
      "summary",
      "ocrText",
      "extractedText",
    ]);
    expect(assets.settings.displayedAttributes).toContain("summary");
    expect(assets.settings.displayedAttributes).toContain("summaryShort");
  });

  it("filters connector tools by runnability and keeps their input schema display-only", () => {
    const connectorTools = MEILISEARCH_INDEX_DEFINITIONS.find(
      (definition) => definition.name === "connectorTools",
    );

    if (!connectorTools) throw new Error("Missing connectorTools index definition");

    expect(connectorTools.settings.filterableAttributes).toEqual([
      "id",
      "source",
      "toolkit",
      "organizationId",
      "connectorId",
      "deprecated",
      "readOnly",
      "requiresApproval",
      "noAuth",
    ]);
    expect(connectorTools.settings.searchableAttributes).toEqual([
      "name",
      "description",
      "toolkitName",
      "argumentNames",
      "tags",
    ]);
    expect(connectorTools.settings.displayedAttributes).toContain("inputSchemaJson");
    expect(connectorTools.settings.searchableAttributes).not.toContain("inputSchemaJson");
    expect(connectorTools.settings.pagination?.maxTotalHits).toBeGreaterThanOrEqual(1000);
    expect(textDocumentTemplate("connectorTools")).toMatch(new RegExp(`^${DOCUMENT_PREFIX}`));
    expect(textDocumentTemplate("connectorTools")).toContain("{{doc.name}}");
    expect(textDocumentTemplate("connectorTools")).toContain("{{doc.argumentText | truncatewords");
    expect(connectorTools.settings.displayedAttributes).toContain("argumentText");
    expect(textDocumentTemplate("connectorTools")).not.toContain("inputSchemaJson");
  });

  it("returns one story per hit and filters its readership without returning or embedding it", () => {
    const stories = MEILISEARCH_INDEX_DEFINITIONS.find(
      (definition) => definition.name === "stories",
    );

    if (!stories) throw new Error("Missing stories index definition");

    expect(stories.settings.filterableAttributes).toEqual([
      "id",
      "orgId",
      "storyId",
      "gate",
      "workspace",
      "readerMemberIds",
    ]);
    expect(stories.settings.searchableAttributes).toEqual(["title", "whereStands", "text"]);
    expect(stories.settings.sortableAttributes).toEqual(["lastActivityAt"]);
    expect(stories.settings.distinctAttribute).toBe("storyId");
    expect(stories.settings.displayedAttributes).toEqual(
      expect.arrayContaining(["id", "storyId", "gate", "workspace", "title", "text"]),
    );
    expect(stories.settings.displayedAttributes).not.toContain("readerMemberIds");
    expect(stories.settings.foreignKeys).toBeUndefined();
    expect(textDocumentTemplate("stories")).toBe(
      `${DOCUMENT_PREFIX}A story titled {{doc.title}}.{% if doc.whereStands %} Where it stands: {{doc.whereStands}}{% endif %} Content: {{doc.text | truncatewords: 200}}`,
    );
    expect(textDocumentTemplate("stories")).not.toContain("readerMemberIds");
    expect(textDocumentTemplate("stories")).not.toContain("gate");
  });

  it("filters asset parts by the asset readership without hydrating their file", () => {
    const assetParts = MEILISEARCH_INDEX_DEFINITIONS.find(
      (definition) => definition.name === "assetParts",
    );
    const assets = MEILISEARCH_INDEX_DEFINITIONS.find((definition) => definition.name === "assets");

    if (!(assetParts && assets)) throw new Error("Missing asset index definitions");

    expect(assetParts.settings.filterableAttributes).toEqual([
      ...assets.settings.filterableAttributes.slice(0, 1),
      "fileUploadId",
      ...assets.settings.filterableAttributes.slice(1),
    ]);
    expect(assetParts.settings.searchableAttributes).toEqual(["label", "text", "fileName"]);
    expect(assetParts.settings.sortableAttributes).toEqual(["createdAt", "index"]);
    expect(assetParts.settings.foreignKeys).toBeUndefined();
    expect(textDocumentTemplate("assetParts")).toBe(
      `${DOCUMENT_PREFIX}{{doc.label}} of {{doc.fileName}}: {{doc.text | truncatewords: 500}}`,
    );
  });
});

describe("AssetPartsIndexDocumentSchema", () => {
  const part: AssetPartsIndexDocument = {
    id: "upload-1:3",
    fileUploadId: "upload-1",
    orgId: "org-1",
    kind: "page",
    index: 2,
    number: 3,
    label: "Page 3",
    fileName: "report.pdf",
    mimeType: "application/pdf",
    text: "Quarterly revenue grew.",
    source: "post",
    teamId: "team-1",
    postId: "post-1",
    sharedWithMembers: [],
    sharedWithCircles: ["team-2"],
    authorMemberId: "member-1",
    createdAt: 1_790_000_000_000,
  };

  it("round-trips a part document", () => {
    const encoded = Schema.encodeSync(AssetPartsIndexDocumentSchema)(part);

    expect(Schema.decodeUnknownSync(AssetPartsIndexDocumentSchema)(encoded)).toEqual(part);
  });

  it("rejects an unknown part kind and a fractional page number", () => {
    const decode = Schema.decodeUnknownSync(AssetPartsIndexDocumentSchema);

    expect(() => decode({ ...part, kind: "chapter" })).toThrow();
    expect(() => decode({ ...part, number: 2.5 })).toThrow();
  });
});

describe("callChatMessageId", () => {
  it("reads the chat message back from any part of a chat document", () => {
    expect(callChatMessageId("callchat_message-7")).toStrictEqual(Option.some("message-7"));
    expect(callChatMessageId("callchat_message-7_p1")).toStrictEqual(Option.some("message-7"));
    expect(callChatMessageId("callturn_call-1_14")).toStrictEqual(Option.none());
  });
});
