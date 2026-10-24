import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Option } from "effect";
import { Audience } from "#ai/tools/audience";
import { loadCircleAgentThread } from "./transcript";

const READER = {
  audience: Audience.Circle({
    circleId: ALL_HANDS_TEAM_ID,
    allowedCircleIds: [ALL_HANDS_TEAM_ID],
    sourcePostId: ALL_HANDS_DISCUSSION_POST_ID,
    sourceReplyId: Option.none(),
  }),
  viewer: { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID },
};

const ARRIVED_AT = new Date("2026-10-12T09:00:00.000Z");

const SAID_AT = new Date("2026-10-05T14:00:00.000Z");

const REPLIED_AT = new Date("2026-10-12T09:05:00.000Z");

describe("loadCircleAgentThread", () => {
  it.effect(
    "keeps uploaded attachments in empty roots and truncated replies, excluding pending uploads",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.teamMessageBoardPostComment.createMany({
          data: [
            {
              id: "attachment-root",
              postId: ALL_HANDS_DISCUSSION_POST_ID,
              authorId: BRUNO_MEMBER_ID,
              content: { type: "doc", content: [] },
              createdAt: ARRIVED_AT,
            },
            {
              id: "attachment-child",
              postId: ALL_HANDS_DISCUSSION_POST_ID,
              authorId: FABIA_MEMBER_ID,
              repliesToId: "attachment-root",
              content: {
                type: "doc",
                content: [
                  {
                    type: "paragraph",
                    content: [{ type: "text", text: "See the uploads ".repeat(200) }],
                  },
                  { type: "image", attrs: { id: "attachment-child-image", title: "image.png" } },
                ],
              },
              createdAt: REPLIED_AT,
            },
          ],
        });
        yield* db.fileUpload.createMany({
          data: Array.flatMap(["attachment-root", "attachment-child"], (commentId) =>
            Array.map(
              [
                { kind: "image", fileName: "image.png", mimeType: "image/png" },
                { kind: "video", fileName: "video.mp4", mimeType: "video/mp4" },
                { kind: "file", fileName: "notes.pdf", mimeType: "application/pdf" },
                { kind: "pending", fileName: "pending.pdf", mimeType: "application/pdf" },
              ],
              ({ kind, ...file }) => ({
                ...file,
                id: `${commentId}-${kind}`,
                commentId,
                fileSize: 1024,
                memberId: BRUNO_MEMBER_ID,
                bucket: "test",
                objectUrl: `https://files.example.com/${file.fileName}`,
                status: kind === "pending" ? ("Pending" as const) : ("Uploaded" as const),
              }),
            ),
          ),
        });

        const thread = yield* loadCircleAgentThread({
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          threadRootId: "attachment-root",
          sourceReplyId: "attachment-child",
          ...READER,
        });
        const { replies } = Option.getOrThrow(thread);

        expect(replies).toHaveLength(2);
        for (const [index, reply] of replies.entries()) {
          const id = index === 0 ? "attachment-root" : "attachment-child";

          expect(reply.text).toContain(`<Image assetId="${id}-image" title="image.png" />`);
          expect(reply.text).toContain(`<Video assetId="${id}-video" title="video.mp4" />`);
          expect(reply.text).toContain(
            `<FileDownload attachmentId="${id}-file" label="notes.pdf" mime="application/pdf" size="1 KB" />`,
          );
          expect(reply.text.match(/<Image /g)).toHaveLength(1);
          expect(reply.text).not.toContain("pending.pdf");
          expect(reply.truncated).toBe(index === 1);
        }
        expect(replies[1].text).toContain("See the uploads");
        expect(replies[1].isSource).toBe(true);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "dates a reply moved in from a DM by when it was said and others by when they were sent",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.teamMessageBoardPostComment.create({
          data: {
            id: "thread-moved-root",
            postId: ALL_HANDS_DISCUSSION_POST_ID,
            authorId: BRUNO_MEMBER_ID,
            content: textDocument("Who owns the rollback?"),
            createdAt: ARRIVED_AT,
            saidAt: SAID_AT,
          },
        });
        yield* db.teamMessageBoardPostComment.create({
          data: {
            id: "thread-native-child",
            postId: ALL_HANDS_DISCUSSION_POST_ID,
            authorId: FABIA_MEMBER_ID,
            repliesToId: "thread-moved-root",
            content: textDocument("I do"),
            createdAt: REPLIED_AT,
          },
        });

        const thread = yield* loadCircleAgentThread({
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          threadRootId: "thread-moved-root",
          sourceReplyId: null,
          ...READER,
        });

        expect(
          Option.map(thread, ({ replies }) =>
            Array.map(replies, ({ text, createdAt }) => ({ text, createdAt })),
          ),
        ).toStrictEqual(
          Option.some([
            { text: "Who owns the rollback?", createdAt: SAID_AT },
            { text: "I do", createdAt: REPLIED_AT },
          ]),
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "carries the hint Reintersect surfaced under a thread reply as its own note",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.teamMessageBoardPostComment.createMany({
          data: [
            {
              id: "thread-hinted-root",
              postId: ALL_HANDS_DISCUSSION_POST_ID,
              authorId: BRUNO_MEMBER_ID,
              content: textDocument("Kicking off the rollback plan"),
              createdAt: ARRIVED_AT,
            },
            {
              id: "thread-hinted-child",
              postId: ALL_HANDS_DISCUSSION_POST_ID,
              authorId: FABIA_MEMBER_ID,
              repliesToId: "thread-hinted-root",
              content: textDocument("Who owns the rollback?"),
              createdAt: REPLIED_AT,
            },
          ],
        });
        yield* db.postReplyHint.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            replyId: "thread-hinted-child",
            status: "answered",
            answer: "Fabia owns the rollback.",
            citations: [],
            promptVersion: "test",
            modelId: "test",
          },
        });

        const thread = yield* loadCircleAgentThread({
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          threadRootId: "thread-hinted-root",
          sourceReplyId: null,
          ...READER,
        });

        expect(
          Option.map(thread, ({ replies }) => Array.map(replies, ({ surfaced }) => surfaced)),
        ).toStrictEqual(
          Option.some([
            [],
            [
              `Reintersect's hint under this message, not the author's words: "Fabia owns the rollback."`,
            ],
          ]),
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});
