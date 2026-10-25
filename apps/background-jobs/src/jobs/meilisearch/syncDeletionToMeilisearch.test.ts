import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  MeilisearchTest,
  MeilisearchTestLayer,
  PosthogTestLayer,
  S3TestLayer,
} from "@reintersect/effect/test";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { memberActorRow } from "#testFixtures/actors";
import { syncCircleToMeilisearch } from "./syncCircleToMeilisearch";
import { syncCommentToMeilisearch } from "./syncCommentToMeilisearch";
import { syncPostDecisionToMeilisearch } from "./syncPostDecisionToMeilisearch";
import { syncPostToMeilisearch } from "./syncPostToMeilisearch";

const MissingRowsLayer = Layer.succeed(PrismaService, {
  team: { findUnique: vi.fn(() => Effect.succeed(null)) },
  teamMessageBoardPost: { findUnique: vi.fn(() => Effect.succeed(null)) },
  teamMessageBoardPostComment: { findUnique: vi.fn(() => Effect.succeed(null)) },
  teamMessageBoardPostDecision: { findFirst: vi.fn(() => Effect.succeed(null)) },
} as never);

const TestLayer = Layer.mergeAll(
  MissingRowsLayer,
  MeilisearchTestLayer,
  PosthogTestLayer,
  S3TestLayer,
);

describe("Meilisearch deletion sync", () => {
  it.effect("updates a post without rewriting its comments", () => {
    const document = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Searchable text" }] }],
    };
    const PostLayer = Layer.succeed(PrismaService, {
      teamMessageBoardPost: {
        findUnique: vi.fn(() =>
          Effect.succeed({
            id: "post-1",
            authorId: "member-1",
            teamId: "circle-1",
            title: document,
            content: document,
            aiGeneratedSummary: null,
            aiGeneratedTitle: null,
            appStreamId: null,
            appStream: null,
            promotedAt: null,
            currentDecision: null,
            createdAt: new Date("2026-07-28T00:00:00.000Z"),
            author: memberActorRow({
              id: "member-1",
              user: { firstName: "Ada", lastName: "Lovelace" },
            }),
            team: { id: "circle-1", orgId: "org-1" },
          }),
        ),
      },
    } as never);

    return Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      yield* syncPostToMeilisearch({ postId: "post-1" });

      expect((yield* meilisearch.getPosts).added).toEqual([
        expect.objectContaining({
          id: "post-1",
          author: "member-1",
          authorName: "Ada Lovelace",
          circle: "circle-1",
        }),
      ]);
      expect(yield* meilisearch.getComments).toEqual({
        added: [],
        deleted: [],
        deletedByFilter: [],
        updated: [],
      });
      expect((yield* meilisearch.getAgentMessages).added).toEqual([
        expect.objectContaining({
          id: "post_post-1",
          conversationKind: "post",
          conversationId: "post-1",
          circleIds: ["circle-1"],
          memberIds: [],
          authorMemberId: "member-1",
          role: "person",
          text: "Searchable text",
          title: "Searchable text",
          parentReplyId: null,
        }),
      ]);
    }).pipe(
      Effect.provide(
        Layer.mergeAll(PostLayer, MeilisearchTestLayer, PosthogTestLayer, S3TestLayer),
      ),
    );
  });

  it.effect("updates a circle without rewriting its posts or comments", () => {
    const CircleLayer = Layer.succeed(PrismaService, {
      team: {
        findUnique: vi.fn(() =>
          Effect.succeed({
            id: "circle-1",
            name: "General",
            emoji: "💬",
            slug: "general",
            image: null,
            orgId: "org-1",
          }),
        ),
      },
    } as never);

    return Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      yield* syncCircleToMeilisearch({ teamId: "circle-1" });

      expect((yield* meilisearch.getCircles).added).toEqual([
        expect.objectContaining({ id: "circle-1" }),
      ]);
      expect((yield* meilisearch.getPosts).added).toEqual([]);
      expect((yield* meilisearch.getComments).added).toEqual([]);
    }).pipe(Effect.provide(Layer.mergeAll(CircleLayer, MeilisearchTestLayer, S3TestLayer)));
  });

  it.effect("indexes a comment before its post summary exists", () => {
    const content = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Early reply" }] }],
    };
    const title = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "New post" }] }],
    };
    const CommentLayer = Layer.succeed(PrismaService, {
      teamMessageBoardPostComment: {
        findUnique: vi.fn(() =>
          Effect.succeed({
            id: "comment-early",
            postId: "post-new",
            authorId: "member-1",
            content,
            createdAt: new Date("2026-07-28T00:00:00.000Z"),
            author: memberActorRow({
              id: "member-1",
              user: { firstName: "Ada", lastName: "Lovelace" },
            }),
            repliesToId: null,
            voiceMemos: [],
            post: {
              id: "post-new",
              title,
              aiGeneratedSummary: null,
              appStream: null,
              team: {
                id: "circle-1",
                orgId: "org-1",
                slug: "general",
                emoji: "💬",
                name: "General",
              },
            },
          }),
        ),
        findMany: vi.fn(() => Effect.succeed([{ id: "comment-early" }])),
      },
    } as never);

    return Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      yield* syncCommentToMeilisearch({ commentId: "comment-early" });

      expect((yield* meilisearch.getComments).added).toEqual([
        expect.objectContaining({
          id: "comment-early",
          contentWithoutMarkdown: "Early reply",
          author: "member-1",
          circle: "circle-1",
          post: "post-new",
        }),
      ]);
      expect((yield* meilisearch.getAgentMessages).added).toEqual([
        expect.objectContaining({
          id: "reply_comment-early",
          conversationKind: "post",
          conversationId: "post-new",
          circleIds: ["circle-1"],
          authorMemberId: "member-1",
          text: "Early reply",
          title: "New post",
          parentReplyId: null,
        }),
      ]);
    }).pipe(
      Effect.provide(
        Layer.mergeAll(CommentLayer, MeilisearchTestLayer, PosthogTestLayer, S3TestLayer),
      ),
    );
  });

  it.effect("removes a comment that becomes hidden while its document is being added", () => {
    const content = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Racing reply" }] }],
    };
    const CommentLayer = Layer.succeed(PrismaService, {
      teamMessageBoardPostComment: {
        findUnique: vi.fn(() =>
          Effect.succeed({
            id: "comment-race",
            postId: "post-1",
            authorId: "member-1",
            content,
            createdAt: new Date("2026-07-28T00:00:00.000Z"),
            author: memberActorRow({
              id: "member-1",
              user: { firstName: "Ada", lastName: "Lovelace" },
            }),
            repliesToId: null,
            voiceMemos: [],
            post: {
              id: "post-1",
              title: content,
              aiGeneratedSummary: null,
              appStream: null,
              team: {
                id: "circle-1",
                orgId: "org-1",
                slug: "general",
                emoji: "💬",
                name: "General",
              },
            },
          }),
        ),
        findMany: vi.fn(() => Effect.succeed([])),
      },
    } as never);

    return Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      yield* syncCommentToMeilisearch({ commentId: "comment-race" });

      expect((yield* meilisearch.getComments).added).toEqual([
        expect.objectContaining({ id: "comment-race" }),
      ]);
      expect((yield* meilisearch.getComments).deleted).toEqual(["comment-race"]);
      expect((yield* meilisearch.getAgentMessages).deleted).toEqual(["reply_comment-race"]);
      expect(yield* meilisearch.getWaitedTaskUids).toEqual([0, 0, 0, 0]);
    }).pipe(
      Effect.provide(
        Layer.mergeAll(CommentLayer, MeilisearchTestLayer, PosthogTestLayer, S3TestLayer),
      ),
    );
  });

  it.effect("removes a missing comment", () =>
    Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      yield* syncCommentToMeilisearch({ commentId: "comment-1" });

      expect((yield* meilisearch.getComments).deleted).toEqual(["comment-1"]);
      expect((yield* meilisearch.getAgentMessages).deleted).toEqual(["reply_comment-1"]);
      expect(yield* meilisearch.getWaitedTaskUids).toEqual([0, 0]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("removes a missing post with its comments, decision and calls", () =>
    Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      yield* syncPostToMeilisearch({ postId: "post-1" });

      expect((yield* meilisearch.getPosts).deleted).toEqual(["post-1"]);
      expect((yield* meilisearch.getComments).deletedByFilter).toEqual([
        { filter: 'postId = "post-1"' },
      ]);
      expect((yield* meilisearch.getDecisions).deletedByFilter).toEqual([
        { filter: 'postId = "post-1"' },
      ]);
      expect((yield* meilisearch.getAssets).deletedByFilter).toEqual([
        { filter: 'postId = "post-1"' },
      ]);
      expect((yield* meilisearch.getAssetParts).deletedByFilter).toEqual([
        { filter: 'postId = "post-1"' },
      ]);
      expect((yield* meilisearch.getAgentMessages).deletedByFilter).toEqual([
        { filter: 'conversationId = "post-1"' },
      ]);
      expect((yield* meilisearch.getCalls).deletedByFilter).toEqual([
        { filter: 'postId = "post-1"' },
      ]);
      expect(yield* meilisearch.getWaitedTaskUids).toEqual([0, 0, 0, 0, 0, 0, 0]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("indexes the current decision and drops superseded records for its post", () => {
    const DecisionLayer = Layer.succeed(PrismaService, {
      teamMessageBoardPostDecision: {
        findFirst: vi.fn(() =>
          Effect.succeed({
            id: "decision-2",
            postId: "post-1",
            titleText: "Alert on replica lag",
            summaryText: "Fabia proposed alerting on replica lag.",
            document: {
              type: "doc",
              content: [
                {
                  type: "details",
                  content: [
                    {
                      type: "detailsSummary",
                      content: [{ type: "text", text: "Context" }],
                    },
                    {
                      type: "detailsContent",
                      content: [
                        {
                          type: "paragraph",
                          content: [{ type: "text", text: "Missing signal" }],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
            createdAt: new Date("2026-07-28T00:00:00.000Z"),
            post: {
              authorId: "member-1",
              author: { kind: "member" },
              teamId: "circle-1",
              team: { orgId: "org-1" },
            },
            sourceRun: {
              privateData: {
                extraction: {
                  schemaVersion: "1",
                  outcome: "decided",
                  members: [{ memberId: "member-1", displayName: "Fabia" }],
                  decision: {
                    id: "decision-node-1",
                    statement: "Alert on replica lag.",
                    sources: [{ messageId: "msg_1", quote: "replica lag went unnoticed" }],
                    contributors: [],
                    category: "architecture",
                    impactDomains: ["operations"],
                    evidenceIds: [],
                    goalIds: [],
                  },
                  goals: [],
                  entities: [
                    {
                      id: "ent_1",
                      name: "Zero replica",
                      kind: "system",
                      sources: [{ messageId: "msg_1", quote: "replica lag went unnoticed" }],
                    },
                  ],
                  evidence: [],
                  options: [],
                  actionItems: [],
                  reviewTriggers: [],
                  unresolvedQuestions: [],
                  relatedMembers: [],
                },
              },
            },
          }),
        ),
      },
    } as never);

    return Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      yield* syncPostDecisionToMeilisearch({ postId: "post-1" });

      expect((yield* meilisearch.getDecisions).added).toEqual([
        {
          id: "decision-2",
          orgId: "org-1",
          teamId: "circle-1",
          postId: "post-1",
          author: "member-1",
          circle: "circle-1",
          post: "post-1",
          title: "Alert on replica lag",
          summary: "Fabia proposed alerting on replica lag.",
          context: "Missing signal",
          entityNames: ["Zero replica"],
          decidedAt: 1_785_196_800,
        },
      ]);
      expect((yield* meilisearch.getDecisions).deletedByFilter).toEqual([
        { filter: 'postId = "post-1" AND id NOT IN ["decision-2"]' },
      ]);
    }).pipe(Effect.provide(Layer.mergeAll(DecisionLayer, MeilisearchTestLayer)));
  });

  it.effect("removes every decision document when a post no longer has one", () =>
    Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      yield* syncPostDecisionToMeilisearch({ postId: "post-1" });

      expect((yield* meilisearch.getDecisions).added).toEqual([]);
      expect((yield* meilisearch.getDecisions).deletedByFilter).toEqual([
        { filter: 'postId = "post-1"' },
      ]);
      expect(yield* meilisearch.getWaitedTaskUids).toEqual([0]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("removes a missing circle and all descendant documents", () =>
    Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      yield* syncCircleToMeilisearch({ teamId: "circle-1" });

      expect((yield* meilisearch.getCircles).deleted).toEqual(["circle-1"]);
      expect((yield* meilisearch.getPosts).deletedByFilter).toEqual([
        { filter: 'teamId = "circle-1"' },
      ]);
      expect((yield* meilisearch.getComments).deletedByFilter).toEqual([
        { filter: 'teamId = "circle-1"' },
      ]);
      expect((yield* meilisearch.getDecisions).deletedByFilter).toEqual([
        { filter: 'teamId = "circle-1"' },
      ]);
      expect((yield* meilisearch.getMemories).deletedByFilter).toEqual([
        { filter: 'teamId = "circle-1"' },
      ]);
      expect((yield* meilisearch.getAssetParts).deletedByFilter).toEqual([
        { filter: 'teamId = "circle-1"' },
      ]);
      expect((yield* meilisearch.getImportedMessages).deletedByFilter).toEqual([
        { filter: 'teamId = "circle-1"' },
      ]);
      expect(yield* meilisearch.getWaitedTaskUids).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
    }).pipe(Effect.provide(TestLayer)),
  );
});
