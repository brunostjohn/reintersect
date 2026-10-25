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
  teamId: "circle-1",
  filing: "explicit",
  authorId: "author-1",
  repliesToId: null,
  content: CONTENT,
  createdAt: new Date("2026-08-11T09:30:00.000Z"),
  author,
  team: { id: "circle-1", orgId: "org-1" },
  streamEntry: null,
  post: { appStream, team: { id: "circle-1", orgId: "org-1" } },
  voiceMemos: [],
});

const ADA = memberActorRow({
  id: "member-1",
  user: { firstName: "Ada", lastName: "Lovelace", name: "Ada Lovelace" },
});

interface ChatMessageOptions {
  readonly postId: string | null;
  readonly filing: "pending" | "machine" | "explicit" | "corrected";
}

const makeChatMessage = ({ postId, filing }: ChatMessageOptions) => ({
  ...makeComment(ADA, null),
  postId,
  filing,
  streamEntry: { id: "01KCHATSTREAMENTRY00000000" },
  post: postId === null ? null : { appStream: null, team: { id: "circle-1", orgId: "org-1" } },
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
      expect(document).not.toHaveProperty("assetText");
      expect(document).toMatchObject({
        kind: "reply",
        conversationId: "post-1",
        streamKey: null,
        smallTalk: false,
      });
    }).pipe(Effect.provide(commentLayer(makeComment(ADA, null)))),
  );

  it.effect("indexes an unfiled chat message in its circle with no conversation", () =>
    Effect.gen(function* () {
      const document = yield* loadCommentDocument("comment-1").pipe(Effect.map(Option.getOrThrow));

      expect(document).toMatchObject({
        orgId: "org-1",
        teamId: "circle-1",
        circle: "circle-1",
        postId: null,
        conversationId: null,
        kind: "chat",
        streamKey: "01KCHATSTREAMENTRY00000000",
        smallTalk: false,
      });
      expect(document).not.toHaveProperty("post");
    }).pipe(Effect.provide(commentLayer(makeChatMessage({ postId: null, filing: "pending" })))),
  );

  it.effect("marks a machine-placed message without a conversation as small talk", () =>
    Effect.gen(function* () {
      const document = yield* loadCommentDocument("comment-1").pipe(Effect.map(Option.getOrThrow));

      expect(document).toMatchObject({ kind: "chat", conversationId: null, smallTalk: true });
    }).pipe(Effect.provide(commentLayer(makeChatMessage({ postId: null, filing: "machine" })))),
  );

  it.effect("points a filed chat message at its conversation", () =>
    Effect.gen(function* () {
      const document = yield* loadCommentDocument("comment-1").pipe(Effect.map(Option.getOrThrow));

      expect(document).toMatchObject({
        kind: "chat",
        postId: "post-1",
        conversationId: "post-1",
        post: "post-1",
        smallTalk: false,
      });
    }).pipe(Effect.provide(commentLayer(makeChatMessage({ postId: "post-1", filing: "machine" })))),
  );

  it.effect("dates a message moved in from a DM by when it was said", () =>
    Effect.gen(function* () {
      const document = yield* loadCommentDocument("comment-1").pipe(Effect.map(Option.getOrThrow));

      expect(document.createdAt).toBe(Date.parse("2026-08-04T16:00:00.000Z") / 1000);
    }).pipe(
      Effect.provide(
        commentLayer({
          ...makeChatMessage({ postId: "post-1", filing: "explicit" }),
          saidAt: new Date("2026-08-04T16:00:00.000Z"),
        }),
      ),
    ),
  );

  it.effect("dates every other message by when it was sent", () =>
    Effect.gen(function* () {
      const document = yield* loadCommentDocument("comment-1").pipe(Effect.map(Option.getOrThrow));

      expect(document.createdAt).toBe(Date.parse("2026-08-11T09:30:00.000Z") / 1000);
    }).pipe(
      Effect.provide(
        commentLayer({
          ...makeChatMessage({ postId: "post-1", filing: "explicit" }),
          saidAt: null,
        }),
      ),
    ),
  );

  it.effect("skips a message that belongs to no circle", () =>
    Effect.gen(function* () {
      const document = yield* loadCommentDocument("comment-1");

      expect(Option.isNone(document)).toBe(true);
    }).pipe(
      Effect.provide(
        commentLayer({ ...makeChatMessage({ postId: null, filing: "pending" }), team: null }),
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

  it.effect(
    "names embedded images and tray uploads in assetText and keeps them out of the text",
    () =>
      Effect.gen(function* () {
        const document = yield* loadCommentDocument("comment-1").pipe(
          Effect.map(Option.getOrThrow),
        );

        expect(document).toMatchObject({
          contentWithoutMarkdown: "Build passed",
          assetText: '[image "chart.png"]\n[file "spec.pdf" (application/pdf)]',
        });
      }).pipe(
        Effect.provide(
          commentLayer({
            ...makeComment(ADA, null),
            content: {
              type: "doc",
              content: [
                ...CONTENT.content,
                { type: "image", attrs: { id: "asset-chart", title: "chart.png" } },
              ],
            },
            attachments: [
              { id: "asset-chart", fileName: "chart.png", mimeType: "image/png" },
              { id: "asset-spec", fileName: "spec.pdf", mimeType: "application/pdf" },
            ],
          }),
        ),
      ),
  );
});
