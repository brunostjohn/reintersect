import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { CIRCLE_AGENT_ACTOR_ID, CIRCLE_AGENT_DISPLAY_NAME } from "@reintersect/effect/schema";
import { S3TestLayer } from "@reintersect/effect/test";
import { Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { appActorRow, memberActorRow } from "#testFixtures/actors";
import { loadCommentDocument } from "./commentDocuments";

const CONTENT = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "Build passed" }] }],
};

const makeComment = (author: unknown, appStream: { id: string; name: string } | null) => ({
  id: "comment-1",
  postId: "post-1",
  authorId: "author-1",
  repliesToId: null,
  content: CONTENT,
  createdAt: new Date("2026-08-11T09:30:00.000Z"),
  author,
  post: { appStream, team: { id: "circle-1", orgId: "org-1" } },
});

const commentLayer = (comment: unknown) =>
  Layer.mergeAll(
    Layer.succeed(PrismaService, {
      teamMessageBoardPostComment: { findUnique: vi.fn(() => Effect.succeed(comment)) },
    } as never),
    S3TestLayer,
  );

describe("loadCommentDocument", () => {
  it.effect("keeps only the member author foreign key for a member reply", () =>
    Effect.gen(function* () {
      const document = yield* loadCommentDocument("comment-1").pipe(Effect.map(Option.getOrThrow));

      expect(document).toMatchObject({
        author: "member-1",
        authorKind: "member",
        circle: "circle-1",
        post: "post-1",
        contentWithoutMarkdown: "Build passed",
      });
      expect(document).not.toHaveProperty("authorName");
      expect(document).not.toHaveProperty("authorAvatarUrl");
      expect(document).not.toHaveProperty("appStreamId");
    }).pipe(
      Effect.provide(
        commentLayer(
          makeComment(
            memberActorRow({
              id: "member-1",
              user: { firstName: "Ada", lastName: "Lovelace", name: "Ada Lovelace" },
            }),
            null,
          ),
        ),
      ),
    ),
  );

  it.effect("omits the author foreign key and carries the app identity for an app reply", () =>
    Effect.gen(function* () {
      const document = yield* loadCommentDocument("comment-1").pipe(Effect.map(Option.getOrThrow));

      expect(document).not.toHaveProperty("author");
      expect(document).toMatchObject({
        authorName: "GitHub",
        authorKind: "app",
        authorAvatarUrl: "https://example.com/github.png",
        appStreamId: "stream-1",
        appStreamName: "GitHub",
      });
    }).pipe(
      Effect.provide(
        commentLayer(
          makeComment(
            appActorRow({
              id: "actor-app-1",
              streamId: "stream-1",
              streamName: "GitHub",
              avatarUrl: "https://example.com/github.png",
            }),
            { id: "stream-1", name: "GitHub" },
          ),
        ),
      ),
    ),
  );

  it.effect("carries the agent name and kind with no author key or image for an agent reply", () =>
    Effect.gen(function* () {
      const document = yield* loadCommentDocument("comment-1").pipe(Effect.map(Option.getOrThrow));

      expect(document).toMatchObject({
        authorName: CIRCLE_AGENT_DISPLAY_NAME,
        authorKind: "agent",
        contentWithoutMarkdown: "Build passed",
      });
      expect(document).not.toHaveProperty("author");
      expect(document).not.toHaveProperty("authorAvatarUrl");
      expect(document).not.toHaveProperty("appStreamId");
    }).pipe(
      Effect.provide(
        commentLayer(
          makeComment(
            {
              id: CIRCLE_AGENT_ACTOR_ID,
              kind: "agent",
              displayName: null,
              avatarUrl: null,
              member: null,
              appStream: null,
            },
            null,
          ),
        ),
      ),
    ),
  );
});
