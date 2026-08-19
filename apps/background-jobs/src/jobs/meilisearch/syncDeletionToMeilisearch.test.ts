import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { MeilisearchTest, MeilisearchTestLayer, S3TestLayer } from "@reintersect/effect/test";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { syncCircleToMeilisearch } from "./syncCircleToMeilisearch";
import { syncCommentToMeilisearch } from "./syncCommentToMeilisearch";
import { syncPostToMeilisearch } from "./syncPostToMeilisearch";

const MissingRowsLayer = Layer.succeed(PrismaService, {
  team: { findUnique: vi.fn(() => Effect.succeed(null)) },
  teamMessageBoardPost: { findUnique: vi.fn(() => Effect.succeed(null)) },
  teamMessageBoardPostComment: { findUnique: vi.fn(() => Effect.succeed(null)) },
} as never);

const TestLayer = Layer.mergeAll(MissingRowsLayer, MeilisearchTestLayer, S3TestLayer);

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
            currentDecision: null,
            createdAt: new Date("2026-07-28T00:00:00.000Z"),
            author: { user: { firstName: "Ada", lastName: "Lovelace" } },
            team: { orgId: "org-1" },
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
    }).pipe(Effect.provide(Layer.mergeAll(PostLayer, MeilisearchTestLayer)));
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
            author: {
              subtitle: null,
              user: {
                firstName: "Ada",
                lastName: "Lovelace",
                email: "ada@example.com",
                image: null,
              },
            },
            post: {
              title,
              aiGeneratedSummary: null,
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
    }).pipe(Effect.provide(Layer.mergeAll(CommentLayer, MeilisearchTestLayer)));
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
            author: {
              subtitle: null,
              user: {
                firstName: "Ada",
                lastName: "Lovelace",
                email: "ada@example.com",
                image: null,
              },
            },
            post: {
              title: content,
              aiGeneratedSummary: null,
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
      expect(yield* meilisearch.getWaitedTaskUids).toEqual([0, 0]);
    }).pipe(Effect.provide(Layer.mergeAll(CommentLayer, MeilisearchTestLayer)));
  });

  it.effect("removes a missing comment", () =>
    Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      yield* syncCommentToMeilisearch({ commentId: "comment-1" });

      expect((yield* meilisearch.getComments).deleted).toEqual(["comment-1"]);
      expect(yield* meilisearch.getWaitedTaskUids).toEqual([0]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("removes a missing post and its comments", () =>
    Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      yield* syncPostToMeilisearch({ postId: "post-1" });

      expect((yield* meilisearch.getPosts).deleted).toEqual(["post-1"]);
      expect((yield* meilisearch.getComments).deletedByFilter).toEqual([
        { filter: 'postId = "post-1"' },
      ]);
      expect(yield* meilisearch.getWaitedTaskUids).toEqual([0, 0]);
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
      expect(yield* meilisearch.getWaitedTaskUids).toEqual([0, 0, 0]);
    }).pipe(Effect.provide(TestLayer)),
  );
});
