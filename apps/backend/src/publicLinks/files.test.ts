import type { FileUpload } from "@reintersect/database";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { FABIA_MEMBER_ID, REINTERSECT_ORG_ID } from "@reintersect/database/seedIds";
import { generateShareToken } from "@reintersect/effect/calls";
import { Effect } from "effect";
import { createFileUpload } from "#__test__/fileUpload";
import { minutesAfterBase, paragraphDocument } from "#connect/viewTestFixtures";
import { createPublicLinksTestLayer, seedPostLink, sendPublicLinkRequest } from "./testFixtures";

const fileUrl = (token: string, fileId: string, search = "") =>
  `/public-links/${token}/files/${fileId}${search}`;

const fileDocument = (file: FileUpload) => ({
  type: "doc",
  content: [
    {
      type: file.mimeType.startsWith("video/") ? "video" : "file",
      attrs: { id: file.id, title: file.fileName },
    },
  ],
});

interface AttachOptions {
  readonly file: FileUpload;
  readonly id: string;
}

const attachToPost = Effect.fn("test.attachToPost")(function* ({ file, id }: AttachOptions) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.update({ where: { id }, data: { content: fileDocument(file) } });
  yield* db.fileUpload.update({
    where: { id: file.id },
    data: { uploadLocation: "Post", locationId: id },
  });
});

const attachToReply = Effect.fn("test.attachToReply")(function* ({ file, id }: AttachOptions) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPostComment.update({
    where: { id },
    data: { content: fileDocument(file) },
  });
  yield* db.fileUpload.update({
    where: { id: file.id },
    data: { uploadLocation: "Comment", locationId: id },
  });
});

const seedChatFileLink = Effect.gen(function* () {
  const db = yield* PrismaService;

  const conversation = yield* db.memberAgentConversation.create({
    data: { memberId: FABIA_MEMBER_ID, organizationId: REINTERSECT_ORG_ID, title: "Research" },
  });
  const file = yield* createFileUpload({
    fileName: "brief.pdf",
    agentConversationId: conversation.id,
  });
  const message = yield* db.memberAgentConversationUserMessage.create({
    data: {
      conversationId: conversation.id,
      authorId: FABIA_MEMBER_ID,
      content: paragraphDocument("Read this"),
    },
  });
  const token = yield* generateShareToken;

  yield* db.memberAgentConversationAttachment.create({
    data: { fileUploadId: file.id, userMessageId: message.id, position: 0 },
  });
  yield* db.publicLink.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      kind: "agentChat",
      token,
      agentConversationId: conversation.id,
      title: "Research",
      createdById: FABIA_MEMBER_ID,
      snapshotAt: minutesAfterBase(1),
      snapshot: {
        create: { token, payload: {}, media: [{ fileId: file.id, kind: "file" }] },
      },
    },
  });

  return { token, file, messageId: message.id };
});

describe("public link file route", () => {
  it.scoped(
    "redirects a manifest file to a short-lived URL, inline and as a download",
    Effect.fn(function* () {
      const file = yield* createFileUpload({ fileName: "brief.pdf" });
      const { token, postId } = yield* seedPostLink([
        { fileId: file.id, kind: "file", name: "brief.pdf", size: 1024 },
      ]);

      yield* attachToPost({ file, id: postId });

      const inline = yield* sendPublicLinkRequest(fileUrl(token, file.id));
      const download = yield* sendPublicLinkRequest(fileUrl(token, file.id, "?download=1"));

      for (const response of [inline, download]) {
        expect(response.status).toBe(302);
        expect(response.headers.get("location")).toBe(
          `https://aphrodite.cdn.reintersect.com/${file.objectUrl}`,
        );
        expect(response.headers.get("cache-control")).toBe("private, max-age=3000");
      }
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "answers 404 for a file outside the snapshot manifest",
    Effect.fn(function* () {
      const listed = yield* createFileUpload({ fileName: "brief.pdf" });
      const unlisted = yield* createFileUpload({ fileName: "draft.pdf" });
      const { token, postId } = yield* seedPostLink([{ fileId: listed.id, kind: "file" }]);

      yield* attachToPost({ file: unlisted, id: postId });

      const response = yield* sendPublicLinkRequest(fileUrl(token, unlisted.id));

      expect(response.status).toBe(404);
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "serves only the poster of a video",
    Effect.fn(function* () {
      const video = yield* createFileUpload({
        fileName: "demo.mp4",
        mimeType: "video/mp4",
        bucket: "mux",
      });
      const { token, postId } = yield* seedPostLink([{ fileId: video.id, kind: "videoPoster" }]);

      yield* attachToPost({ file: video, id: postId });

      const original = yield* sendPublicLinkRequest(fileUrl(token, video.id));
      const download = yield* sendPublicLinkRequest(fileUrl(token, video.id, "?download=1"));

      expect(original.status).toBe(404);
      expect(download.status).toBe(404);
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "stops serving files once the link is no longer live",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const file = yield* createFileUpload({ fileName: "brief.pdf" });
      const { token, postId } = yield* seedPostLink([{ fileId: file.id, kind: "file" }]);

      yield* attachToPost({ file, id: postId });
      yield* db.organization.update({
        where: { id: REINTERSECT_ORG_ID },
        data: { publicLinksEnabled: false },
      });

      const response = yield* sendPublicLinkRequest(fileUrl(token, file.id));

      expect(response.status).toBe(404);
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "stops serving a reply's file once the reply is deleted",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const file = yield* createFileUpload({ fileName: "brief.pdf" });
      const { token, doomedReplyId } = yield* seedPostLink([{ fileId: file.id, kind: "file" }]);

      yield* attachToReply({ file, id: doomedReplyId });

      const live = yield* sendPublicLinkRequest(fileUrl(token, file.id));

      yield* db.teamMessageBoardPostComment.delete({ where: { id: doomedReplyId } });

      const deleted = yield* sendPublicLinkRequest(fileUrl(token, file.id));

      expect(live.status).toBe(302);
      expect(deleted.status).toBe(404);
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "stops serving a chat file once the message carrying it is deleted",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const { token, file, messageId } = yield* seedChatFileLink;

      const live = yield* sendPublicLinkRequest(fileUrl(token, file.id));

      yield* db.memberAgentConversationUserMessage.delete({ where: { id: messageId } });

      const deleted = yield* sendPublicLinkRequest(fileUrl(token, file.id));

      expect(live.status).toBe(302);
      expect(deleted.status).toBe(404);
    }, Effect.provide(createPublicLinksTestLayer())),
  );
});
