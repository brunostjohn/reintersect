import { EMBEDDER_NAME_BY_INDEX } from "@reintersect/effect/types";
import { describe, expect, it } from "vitest";
import {
  buildMentionQueries,
  buildPaletteQueries,
  PALETTE_RANKING_SCORE_THRESHOLD,
} from "./meiliQueries";

const DIRECT_MESSAGE_FIELDS = [
  "id",
  "authorMemberId",
  "recipientMemberId",
  "authorName",
  "text",
  "createdAt",
  "editedAt",
];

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
  "summary",
  "summaryShort",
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
  "durationMs",
  "thumbnailUrl",
];

const ASSET_PART_FIELDS = [
  "id",
  "fileUploadId",
  "kind",
  "number",
  "label",
  "startMs",
  "endMs",
  "fileName",
  "mimeType",
  "source",
  "teamId",
  "postId",
  "commentId",
  "commentParentId",
  "conversationId",
];

const AGENT_CONVERSATION_FIELDS = [
  "id",
  "title",
  "summary",
  "agentKind",
  "purpose",
  "messageCount",
  "updatedAt",
  "createdAt",
  "ownerMemberId",
];

const CALL_FIELDS = [
  "id",
  "kind",
  "callId",
  "postId",
  "teamSlug",
  "title",
  "text",
  "createdAt",
  "speakerName",
  "speakerProbable",
  "summaryKind",
  "segmentSeq",
  "messageId",
];

const LINK_FIELDS = [
  "id",
  "connectorResourceId",
  "webPageId",
  "url",
  "host",
  "title",
  "description",
  "excerpt",
  "siteName",
  "thumbnailUrl",
  "faviconId",
  "faviconKey",
];

const IMPORTED_MESSAGE_FIELDS = [
  "id",
  "teamId",
  "provider",
  "circle",
  "sourceChannelName",
  "authorName",
  "authorKind",
  "authorAvatarUrl",
  "kind",
  "text",
  "replyCount",
  "postId",
  "createdAt",
];

const keywordPayloads = {
  posts: { ...base, indexUid: "posts", showMatchesPosition: true },
  comments: {
    ...base,
    indexUid: "comments",
    attributesToCrop: ["contentWithoutMarkdown"],
    cropLength: 40,
    showMatchesPosition: true,
  },
  members: {
    ...base,
    indexUid: "members",
    filter: "deactivated = false",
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
  assetParts: {
    ...base,
    indexUid: "assetParts",
    distinct: "fileUploadId",
    attributesToRetrieve: ASSET_PART_FIELDS,
    attributesToCrop: ["text"],
    cropLength: 40,
    showMatchesPosition: true,
  },
  agentConversations: {
    ...base,
    indexUid: "agentConversations",
    attributesToSearchOn: ["title", "summary", "assetText"],
    attributesToRetrieve: AGENT_CONVERSATION_FIELDS,
    attributesToCrop: ["summary"],
    cropLength: 40,
    showMatchesPosition: true,
  },
  calls: {
    ...base,
    indexUid: "calls",
    attributesToSearchOn: ["text"],
    attributesToRetrieve: CALL_FIELDS,
    showMatchesPosition: true,
  },
  links: {
    ...base,
    indexUid: "links",
    attributesToRetrieve: LINK_FIELDS,
    attributesToCrop: ["description", "excerpt"],
    cropLength: 40,
    showMatchesPosition: true,
  },
  importedMessages: {
    ...base,
    indexUid: "importedMessages",
    attributesToRetrieve: IMPORTED_MESSAGE_FIELDS,
    showMatchesPosition: true,
  },
  directMessages: {
    ...base,
    indexUid: "directMessages",
    attributesToRetrieve: DIRECT_MESSAGE_FIELDS,
    showMatchesPosition: true,
    federationOptions: { weight: 0.9 },
  },
};

const generalWeights = {
  posts: 1,
  comments: 0.95,
  members: 1.1,
  circles: 0.85,
  decisions: 1.15,
  assets: 0.45,
  assetParts: 0.45,
  agentConversations: 0.42,
  links: 0.38,
  importedMessages: 0.7,
  calls: 0.4,
  directMessages: 0.9,
} as const;

const withGeneralWeight = <Index extends keyof typeof keywordPayloads>(index: Index) => ({
  ...keywordPayloads[index],
  federationOptions: { weight: generalWeights[index] },
});

describe("buildPaletteQueries", () => {
  it("builds every index for everything without hybrid on the local runtime", () => {
    const queries = buildPaletteQueries({
      query: "launch",
      category: "everything",
      mode: "hybrid",
      localRuntime: true,
      memoryExtras: true,
      callsEnabled: true,
      directMessagesEnabled: false,
    });

    expect(queries).toEqual([
      withGeneralWeight("posts"),
      withGeneralWeight("comments"),
      withGeneralWeight("members"),
      withGeneralWeight("circles"),
      withGeneralWeight("decisions"),
      withGeneralWeight("assets"),
      withGeneralWeight("assetParts"),
      withGeneralWeight("agentConversations"),
      withGeneralWeight("links"),
      withGeneralWeight("importedMessages"),
      { ...withGeneralWeight("calls"), distinct: "callId" },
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
        memoryExtras: true,
        callsEnabled: true,
        directMessagesEnabled: false,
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
        memoryExtras: true,
        callsEnabled: true,
        directMessagesEnabled: false,
      }).map((query) => query.hybrid),
    ).toEqual([
      { embedder: "posts-text", semanticRatio: 0.5 },
      { embedder: "comments-text", semanticRatio: 0.5 },
      { embedder: "members-text", semanticRatio: 0.5 },
      { embedder: "circles-text", semanticRatio: 0.5 },
      { embedder: "decisions-text", semanticRatio: 0.5 },
      { embedder: "assets-multimodal", semanticRatio: 0.5 },
      { embedder: "assetParts-text", semanticRatio: 0.5 },
      { embedder: "agentConversations-text", semanticRatio: 0.5 },
      { embedder: "links-multimodal", semanticRatio: 0.5 },
      { embedder: "importedMessages-text", semanticRatio: 0.5 },
      { embedder: EMBEDDER_NAME_BY_INDEX.calls, semanticRatio: 0.5 },
    ]);
  });

  it("does not weight an explicit category", () => {
    expect(
      buildPaletteQueries({
        query: "launch",
        category: "files",
        mode: "keyword",
        localRuntime: true,
        memoryExtras: true,
        callsEnabled: true,
        directMessagesEnabled: false,
      }).every((query) => query.federationOptions === undefined),
    ).toBe(true);
  });

  it.each([
    ["people", [keywordPayloads.members]],
    ["circles", [keywordPayloads.circles]],
    ["decisions", [keywordPayloads.decisions]],
    ["files", [keywordPayloads.assets, keywordPayloads.assetParts]],
    ["links", [keywordPayloads.links]],
    ["calls", [keywordPayloads.calls]],
    ["agentChats", [keywordPayloads.agentConversations]],
  ] as const)("builds the %s category", (category, expected) => {
    expect(
      buildPaletteQueries({
        query: "launch",
        category,
        mode: "keyword",
        localRuntime: true,
        memoryExtras: true,
        callsEnabled: true,
        directMessagesEnabled: false,
      }),
    ).toEqual(expected);
  });

  it("keeps one part per file so a long document cannot fill the federated page", () => {
    const queries = buildPaletteQueries({
      query: "launch",
      category: "everything",
      mode: "hybrid",
      localRuntime: false,
      memoryExtras: false,
      callsEnabled: false,
      directMessagesEnabled: false,
    });

    expect(queries.filter((query) => "distinct" in query)).toEqual([
      expect.objectContaining({ indexUid: "assetParts", distinct: "fileUploadId" }),
    ]);
  });

  it("keeps the best moment of each call in everything so one call cannot fill the page", () => {
    const queries = buildPaletteQueries({
      query: "launch",
      category: "everything",
      mode: "keyword",
      localRuntime: true,
      memoryExtras: false,
      callsEnabled: true,
      directMessagesEnabled: false,
    });

    expect(queries.filter((query) => "distinct" in query)).toEqual([
      expect.objectContaining({ indexUid: "assetParts", distinct: "fileUploadId" }),
      expect.objectContaining({ indexUid: "calls", distinct: "callId" }),
    ]);
  });

  it("searches every call document by what was said, with no filter and every match", () => {
    const [calls] = buildPaletteQueries({
      query: "launch",
      category: "calls",
      mode: "keyword",
      localRuntime: true,
      memoryExtras: false,
      callsEnabled: true,
      directMessagesEnabled: false,
    });

    expect(calls).toEqual(keywordPayloads.calls);
    expect(calls).not.toHaveProperty("filter");
    expect(calls).not.toHaveProperty("distinct");
    expect(calls?.attributesToRetrieve).not.toContain("circleIds");
    expect(calls?.attributesToRetrieve).not.toContain("speakerMemberId");
  });

  it("searches calls and agent chats with their own embedders", () => {
    const hybridOf = (category: "calls" | "agentChats") =>
      buildPaletteQueries({
        query: "launch",
        category,
        mode: "hybrid",
        localRuntime: false,
        memoryExtras: true,
        callsEnabled: true,
        directMessagesEnabled: false,
      });

    expect(hybridOf("calls")).toEqual([
      {
        ...keywordPayloads.calls,
        hybrid: { embedder: EMBEDDER_NAME_BY_INDEX.calls, semanticRatio: 0.5 },
      },
    ]);
    expect(hybridOf("agentChats")).toEqual([
      {
        ...keywordPayloads.agentConversations,
        hybrid: { embedder: "agentConversations-text", semanticRatio: 0.5 },
      },
    ]);
  });

  it("builds nothing for calls when the calls flag is off", () => {
    expect(
      buildPaletteQueries({
        query: "launch",
        category: "calls",
        mode: "keyword",
        localRuntime: true,
        memoryExtras: true,
        callsEnabled: false,
        directMessagesEnabled: false,
      }),
    ).toEqual([]);
  });

  it("searches direct messages from everything when they are on", () => {
    const queries = buildPaletteQueries({
      query: "launch",
      category: "everything",
      mode: "hybrid",
      localRuntime: false,
      memoryExtras: false,
      callsEnabled: false,
      directMessagesEnabled: true,
    });
    const directMessages = queries.find(({ indexUid }) => indexUid === "directMessages");

    expect(directMessages).toEqual({
      ...keywordPayloads.directMessages,
      hybrid: { embedder: EMBEDDER_NAME_BY_INDEX.directMessages, semanticRatio: 0.5 },
    });
    expect(directMessages?.attributesToRetrieve).not.toContain("orgId");
    expect(directMessages?.attributesToRetrieve).not.toContain("participantMemberIds");
    expect(directMessages).not.toHaveProperty("filter");
  });

  it.each([
    "everything",
    "conversations",
    "people",
    "circles",
    "decisions",
    "files",
    "calls",
    "links",
    "agentChats",
  ] as const)("never queries direct messages from %s while they are off", (category) => {
    const indexesFor = (query: string, mode: "keyword" | "hybrid") =>
      buildPaletteQueries({
        query,
        category,
        mode,
        localRuntime: false,
        memoryExtras: true,
        callsEnabled: true,
        directMessagesEnabled: false,
      }).map(({ indexUid }) => indexUid);

    expect(indexesFor("launch", "keyword")).not.toContain("directMessages");
    expect(indexesFor("launch", "hybrid")).not.toContain("directMessages");
    expect(indexesFor("", "keyword")).not.toContain("directMessages");
  });

  it("builds nothing for agent chats when memory extras are off", () => {
    expect(
      buildPaletteQueries({
        query: "launch",
        category: "agentChats",
        mode: "keyword",
        localRuntime: true,
        memoryExtras: false,
        callsEnabled: true,
        directMessagesEnabled: false,
      }),
    ).toEqual([]);
  });

  it("searches app objects only from the member's live installs", () => {
    const queries = buildPaletteQueries({
      query: "ticket",
      category: "everything",
      mode: "hybrid",
      localRuntime: false,
      memoryExtras: false,
      callsEnabled: false,
      directMessagesEnabled: false,
      appInstallIds: ["install-1", "install-2"],
    });

    expect(queries.at(-1)).toEqual({
      ...base,
      q: "ticket",
      indexUid: "appObjects",
      attributesToRetrieve: [
        "id",
        "appId",
        "installId",
        "kind",
        "externalId",
        "title",
        "subtitle",
        "url",
        "updatedAt",
      ],
      attributesToCrop: ["body"],
      cropLength: 40,
      showMatchesPosition: true,
      federationOptions: { weight: 0.38 },
      filter: 'installId IN ["install-1","install-2"]',
      hybrid: { embedder: EMBEDDER_NAME_BY_INDEX.appObjects, semanticRatio: 0.5 },
    });
  });

  it("leaves app objects out without a live install or outside everything", () => {
    const options = {
      query: "ticket",
      mode: "keyword",
      localRuntime: true,
      memoryExtras: false,
      callsEnabled: false,
      directMessagesEnabled: false,
    } as const;

    expect(
      buildPaletteQueries({ ...options, category: "everything" }).map(({ indexUid }) => indexUid),
    ).not.toContain("appObjects");
    expect(
      buildPaletteQueries({ ...options, category: "links", appInstallIds: ["install-1"] }).map(
        ({ indexUid }) => indexUid,
      ),
    ).toEqual(["links"]);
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
  const agentConversation = {
    indexUid: "agentConversations",
    q: "ada",
    attributesToSearchOn: ["title", "summary"],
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

  it("queries the agent conversations index when that type is requested", () => {
    expect(buildMentionQueries({ query: "ada", types: ["agentConversation"] })).toEqual([
      agentConversation,
    ]);
  });
});

describe("blank category queries", () => {
  it.each([
    ["conversations", ["createdAt:desc", "createdAt:desc"]],
    ["people", ["createdAt:desc"]],
    ["circles", ["name:asc"]],
    ["decisions", ["decidedAt:desc"]],
    ["files", ["createdAt:desc"]],
    ["calls", ["createdAt:desc"]],
    ["links", ["lastSharedAt:desc"]],
    ["agentChats", ["updatedAt:desc"]],
  ] as const)("sorts %s without semantic search", (category, sorts) => {
    const queries = buildPaletteQueries({
      query: "",
      category,
      mode: "keyword",
      localRuntime: false,
      memoryExtras: true,
      callsEnabled: true,
      directMessagesEnabled: false,
    });

    expect(queries.map((query) => query.sort?.[0])).toEqual(sorts);
    expect(queries.every((query) => query.hybrid === undefined)).toBe(true);
  });
});
