import { appObjectsAccessFilter } from "@reintersect/effect/services";
import { EMBEDDER_NAME_BY_INDEX } from "@reintersect/effect/types";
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

  it("searches imported chat messages within the authorized circles with the imported ratio", () => {
    const queries = buildSearchQueries({
      circleIds: ["circle-1"],
      keywordOnly: false,
      kinds: ["importedMessage"],
      memberId: "member-1",
      orgId: "org-1",
      query: "deploy stuck",
    });

    expect(queries).toEqual([
      expect.objectContaining({
        indexUid: "importedMessages",
        filter: 'orgId = "org-1" AND teamId IN ["circle-1"]',
        attributesToCrop: ["text", "threadText"],
        hybrid: { embedder: "importedMessages-text", semanticRatio: 0.5 },
      }),
    ]);
  });

  it("searches direct messages only between the two people it is given", () => {
    const options = {
      circleIds: ["circle-1"],
      keywordOnly: false,
      kinds: ["directMessage"],
      memberId: "member-1",
      orgId: "org-1",
      query: "the invoice",
    } as const;

    expect(buildSearchQueries(options)).toEqual([]);
    expect(
      buildSearchQueries({ ...options, directMessageParticipants: ["member-1", "member-2"] }),
    ).toEqual([
      expect.objectContaining({
        indexUid: "directMessages",
        filter:
          'orgId = "org-1" AND participantMemberIds = "member-1" AND participantMemberIds = "member-2"',
        attributesToCrop: ["text"],
        hybrid: { embedder: "directMessages-text", semanticRatio: 0.5 },
      }),
    ]);
    expect(
      buildSearchQueries({
        ...options,
        kinds: ["conversation"],
        directMessageParticipants: ["member-1", "member-2"],
      }),
    ).toEqual([expect.objectContaining({ indexUid: "posts" })]);
  });

  it("searches every direct conversation of one member when given only that member", () => {
    const options = {
      circleIds: [],
      keywordOnly: true,
      kinds: ["directMessage"],
      memberId: "member-1",
      orgId: "org-1",
      query: "the invoice",
    } as const;

    expect(buildSearchQueries({ ...options, directMessageParticipants: ["member-1"] })).toEqual([
      expect.objectContaining({
        indexUid: "directMessages",
        filter: 'orgId = "org-1" AND participantMemberIds = "member-1"',
      }),
    ]);
    expect(buildSearchQueries({ ...options, directMessageParticipants: [] })).toEqual([]);
  });

  it("searches every call turn, chat message and summary item within the authorized circles", () => {
    const queries = buildSearchQueries({
      circleIds: ["circle-1"],
      keywordOnly: true,
      kinds: ["call"],
      memberId: "member-1",
      orgId: "org-1",
      query: "retry budget",
    });

    expect(queries).toEqual([
      expect.objectContaining({
        indexUid: "calls",
        filter: 'orgId = "org-1" AND circleIds IN ["circle-1"]',
        attributesToCrop: ["text"],
        attributesToRetrieve: expect.arrayContaining([
          "callId",
          "kind",
          "messageId",
          "segmentSeq",
          "speakerName",
          "summaryKind",
        ]),
      }),
    ]);
    expect(queries[0]).not.toHaveProperty("distinct");
  });

  it("skips calls when no circles are accessible", () => {
    expect(
      buildSearchQueries({
        circleIds: [],
        keywordOnly: true,
        kinds: ["call"],
        memberId: "member-1",
        orgId: "org-1",
        query: "retry budget",
      }),
    ).toEqual([]);
  });

  it("skips imported messages when no circles are accessible", () => {
    expect(
      buildSearchQueries({
        circleIds: [],
        keywordOnly: true,
        kinds: ["importedMessage"],
        memberId: "member-1",
        orgId: "org-1",
        query: "deploy",
      }),
    ).toEqual([]);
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
    const [query, partQuery] = buildSearchQueries({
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
    expect(partQuery).toEqual({
      indexUid: "assetParts",
      q: "whiteboard sketch",
      filter: query?.filter,
      distinct: "fileUploadId",
      rankingScoreThreshold: 0.1,
      attributesToCrop: ["text"],
      cropLength: 60,
      attributesToRetrieve: ["fileUploadId", "id", "kind", "label", "number", "startMs"],
      hybrid: { embedder: "assetParts-text", semanticRatio: 0.5 },
    });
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

    const filter =
      'orgId = "org-1" AND (ownerMemberId = "member-1" OR sharedWithMembers = "member-1")';

    expect(queries).toEqual([
      expect.objectContaining({ indexUid: "assets", filter }),
      expect.objectContaining({ indexUid: "assetParts", filter }),
    ]);
    expect(queries[0]).not.toHaveProperty("hybrid");
    expect(queries[1]).not.toHaveProperty("hybrid");
  });

  it("keeps one part per file so a long document cannot fill the federated page", () => {
    const [assetQuery, partQuery] = buildSearchQueries({
      circleIds: ["circle-1"],
      keywordOnly: true,
      kinds: ["file"],
      memberId: "member-1",
      orgId: "org-1",
      query: "quarterly revenue",
    });

    expect(partQuery).toHaveProperty("distinct", "fileUploadId");
    expect(assetQuery).not.toHaveProperty("distinct");
  });

  it("builds the same queries with member files on as with the flag omitted", () => {
    const options = {
      circleIds: ["circle-1"],
      keywordOnly: false,
      kinds: ["file", "conversation", "person"] as const,
      memberId: "member-1",
      orgId: "org-1",
      query: "launch",
    };

    expect(buildSearchQueries({ ...options, memberFiles: true })).toStrictEqual(
      buildSearchQueries(options),
    );
  });

  it("limits files to circle attachments when member files are off", () => {
    const queries = buildSearchQueries({
      circleIds: ["circle-1", "circle-2"],
      keywordOnly: true,
      kinds: ["file"],
      memberFiles: false,
      memberId: "member-1",
      orgId: "org-1",
      query: "whiteboard sketch",
    });

    const filter = 'orgId = "org-1" AND (teamId IN ["circle-1","circle-2"])';

    expect(queries).toEqual([
      expect.objectContaining({ indexUid: "assets", filter }),
      expect.objectContaining({ indexUid: "assetParts", filter }),
    ]);
    expect(JSON.stringify(queries)).not.toMatch(
      /ownerMemberId|sharedWithMembers|sharedWithCircles/u,
    );
  });

  it("drops file search entirely when member files are off and no circle is readable", () => {
    const queries = buildSearchQueries({
      circleIds: [],
      keywordOnly: true,
      kinds: ["file", "person"],
      memberFiles: false,
      memberId: "member-1",
      orgId: "org-1",
      query: "receipt",
    });

    expect(queries.map(({ indexUid }) => indexUid)).toEqual(["members"]);
  });

  it("searches app objects under the palette's tenant rule, limited to the live installs given", () => {
    const queries = buildSearchQueries({
      appInstallIds: ["install-1", "install-2"],
      circleIds: ["circle-1"],
      keywordOnly: false,
      kinds: ["appObject"],
      memberId: "member-1",
      orgId: "org-1",
      query: "onboarding checklist",
    });

    expect(queries).toEqual([
      expect.objectContaining({
        indexUid: "appObjects",
        filter: `${appObjectsAccessFilter({ circleIds: ["circle-1"], devMemberId: "member-1", orgId: "org-1" })} AND installId IN ["install-1", "install-2"]`,
        attributesToCrop: ["body"],
        hybrid: { embedder: "appObjects-text", semanticRatio: 0.5 },
      }),
    ]);
    expect(queries[0]?.filter).toBe(
      'orgId = "org-1" AND (installKind = "workspace" OR devMemberId = "member-1") AND (visibility = "workspace" OR circleIds IN ["circle-1"]) AND installId IN ["install-1", "install-2"]',
    );
    expect(queries[0]?.attributesToRetrieve).not.toContain("body");
  });

  it("keeps workspace-visible app objects searchable when no circle is readable", () => {
    const queries = buildSearchQueries({
      appInstallIds: ["install-1"],
      circleIds: [],
      keywordOnly: true,
      kinds: ["appObject", "decision"],
      memberId: "member-1",
      orgId: "org-1",
      query: "incident",
    });

    expect(queries.map(({ indexUid }) => indexUid)).toEqual(["appObjects"]);
    expect(queries[0]?.filter).toContain('visibility = "workspace" OR circleIds IN []');
  });

  it("leaves the member's dev installs out of the filter when member-only content is off", () => {
    const queries = buildSearchQueries({
      appInstallIds: ["install-1"],
      circleIds: ["circle-1"],
      keywordOnly: true,
      kinds: ["appObject"],
      memberFiles: false,
      memberId: "member-1",
      orgId: "org-1",
      query: "incident",
    });

    expect(queries[0]?.filter).toBe(
      'orgId = "org-1" AND installKind = "workspace" AND (visibility = "workspace" OR circleIds IN ["circle-1"]) AND installId IN ["install-1"]',
    );
  });

  it("skips app objects without a live install, or when the kind was not asked for", () => {
    const base = {
      circleIds: ["circle-1"],
      keywordOnly: true,
      memberId: "member-1",
      orgId: "org-1",
      query: "incident",
    };

    expect(buildSearchQueries({ ...base, appInstallIds: [], kinds: ["appObject"] })).toEqual([]);
    expect(buildSearchQueries({ ...base, kinds: ["appObject"] })).toEqual([]);
    expect(
      buildSearchQueries({ ...base, appInstallIds: ["install-1"], kinds: ["decision"] }).map(
        ({ indexUid }) => indexUid,
      ),
    ).toEqual(["decisions"]);
  });

  it("searches the stories a member reads, and only ungated story text for anyone else", () => {
    const base = {
      circleIds: ["circle-1"],
      keywordOnly: false,
      kinds: ["story"],
      memberId: "member-1",
      orgId: "org-1",
      query: "pricing page",
    } as const;

    expect(buildSearchQueries({ ...base, storyReach: "reader" })).toEqual([
      expect.objectContaining({
        indexUid: "stories",
        filter: 'orgId = "org-1" AND (workspace = true OR readerMemberIds = "member-1")',
        attributesToCrop: ["text"],
        attributesToRetrieve: ["gate", "id", "storyId"],
        hybrid: { embedder: EMBEDDER_NAME_BY_INDEX.stories, semanticRatio: 0.5 },
      }),
    ]);
    expect(buildSearchQueries({ ...base, storyReach: "ungated" })).toEqual([
      expect.objectContaining({
        indexUid: "stories",
        filter: 'orgId = "org-1" AND gate IS NULL',
      }),
    ]);
  });

  it("skips stories when the caller can read none, or when the kind was not asked for", () => {
    const base = {
      circleIds: [],
      keywordOnly: true,
      memberId: "member-1",
      orgId: "org-1",
      query: "pricing page",
    };

    expect(buildSearchQueries({ ...base, kinds: ["story"] })).toEqual([]);
    expect(
      buildSearchQueries({ ...base, kinds: ["story"], storyReach: "ungated" }).map(
        ({ indexUid }) => indexUid,
      ),
    ).toEqual(["stories"]);
    expect(
      buildSearchQueries({ ...base, kinds: ["person"], storyReach: "reader" }).map(
        ({ indexUid }) => indexUid,
      ),
    ).toEqual(["members"]);
  });
});
