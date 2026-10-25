import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { loadPostMessageDocument, loadReplyMessageDocument } from "./postMessageDocuments";

const CREATED_AT = new Date("2026-09-10T08:00:00.000Z");

const paragraph = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const POST = {
  authorId: "member-1",
  content: paragraph("The replica fell behind overnight."),
  createdAt: CREATED_AT,
  id: "post-1",
  team: { id: "circle-1", orgId: "org-1" },
  title: paragraph("Replica lag"),
};

const REPLY = {
  authorId: "member-2",
  content: paragraph("Alerting is live now."),
  createdAt: CREATED_AT,
  id: "reply-1",
  post: { id: "post-1", team: { id: "circle-1", orgId: "org-1" }, title: paragraph("Replica lag") },
  repliesToId: "reply-parent",
  voiceMemos: [],
};

const makePrismaLayer = (rows: { post?: unknown; reply?: unknown }) =>
  Layer.succeed(PrismaService, {
    teamMessageBoardPost: { findUnique: vi.fn(() => Effect.succeed(rows.post ?? null)) },
    teamMessageBoardPostComment: { findUnique: vi.fn(() => Effect.succeed(rows.reply ?? null)) },
  } as never);

describe("loadPostMessageDocument", () => {
  it.effect("indexes the post root against its circle", () =>
    Effect.gen(function* () {
      const document = yield* loadPostMessageDocument("post-1");

      expect(Option.getOrThrow(document)).toEqual({
        id: "post_post-1",
        orgId: "org-1",
        conversationKind: "post",
        conversationId: "post-1",
        memberIds: [],
        circleIds: ["circle-1"],
        authorMemberId: "member-1",
        role: "person",
        text: "The replica fell behind overnight.",
        createdAt: Math.floor(CREATED_AT.getTime() / 1000),
        title: "Replica lag",
        parentReplyId: null,
      });
    }).pipe(Effect.provide(makePrismaLayer({ post: POST }))),
  );

  it.effect("skips a post whose body is empty", () =>
    Effect.gen(function* () {
      expect(yield* loadPostMessageDocument("post-1")).toEqual(Option.none());
    }).pipe(Effect.provide(makePrismaLayer({ post: { ...POST, content: paragraph("  ") } }))),
  );

  it.effect("returns no document for a missing post", () =>
    Effect.gen(function* () {
      expect(yield* loadPostMessageDocument("post-1")).toEqual(Option.none());
    }).pipe(Effect.provide(makePrismaLayer({}))),
  );
});

describe("loadReplyMessageDocument", () => {
  it.effect("carries the parent reply and the post title", () =>
    Effect.gen(function* () {
      const document = yield* loadReplyMessageDocument("reply-1");

      expect(Option.getOrThrow(document)).toEqual({
        id: "reply_reply-1",
        orgId: "org-1",
        conversationKind: "post",
        conversationId: "post-1",
        memberIds: [],
        circleIds: ["circle-1"],
        authorMemberId: "member-2",
        role: "person",
        text: "Alerting is live now.",
        createdAt: Math.floor(CREATED_AT.getTime() / 1000),
        title: "Replica lag",
        parentReplyId: "reply-parent",
      });
    }).pipe(Effect.provide(makePrismaLayer({ reply: REPLY }))),
  );

  it.effect("titles a reply in a conversation derived from chat by its machine title", () =>
    Effect.gen(function* () {
      const document = yield* loadReplyMessageDocument("reply-1");

      expect(Option.getOrThrow(document)).toMatchObject({
        title: "Weekly planning call moved to Tuesday at 10am",
      });
    }).pipe(
      Effect.provide(
        makePrismaLayer({
          reply: {
            ...REPLY,
            post: {
              ...REPLY.post,
              title: { type: "doc", content: [{ type: "paragraph" }] },
              aiGeneratedTitle: "Weekly planning call moved to Tuesday at 10am",
            },
          },
        }),
      ),
    ),
  );

  it.effect("names the reply's files in assetText and keeps them out of the text", () =>
    Effect.gen(function* () {
      const document = yield* loadReplyMessageDocument("reply-1");

      expect(Option.getOrThrow(document)).toMatchObject({
        text: "Alerting is live now.",
        assetText: '[image "dashboard.png"]\n[file "runbook.pdf" (application/pdf)]',
      });
    }).pipe(
      Effect.provide(
        makePrismaLayer({
          reply: {
            ...REPLY,
            content: {
              type: "doc",
              content: [
                ...paragraph("Alerting is live now.").content,
                { type: "image", attrs: { id: "asset-dashboard", title: "dashboard.png" } },
              ],
            },
            attachments: [
              { id: "asset-runbook", fileName: "runbook.pdf", mimeType: "application/pdf" },
            ],
          },
        }),
      ),
    ),
  );

  it.effect("returns no document for a missing reply", () =>
    Effect.gen(function* () {
      expect(yield* loadReplyMessageDocument("reply-1")).toEqual(Option.none());
    }).pipe(Effect.provide(makePrismaLayer({}))),
  );
});
