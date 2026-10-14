import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { minutesAfterBase, paragraphDocument } from "#connect/viewTestFixtures";
import { seedChatConversation, seedMessageFile } from "#publicLinks/snapshot/chatTestFixtures";
import { seedChatConversationLink, seedChatMessageLink } from "./chatLinkFixtures";
import { createPublicLinksTestLayer, sendPublicLinkRequest } from "./testFixtures";

const fileUrl = (token: string, fileId: string, search = "") =>
  `/public-links/${token}/files/${fileId}${search}`;

describe("public link file route for a chat message", () => {
  it.scoped(
    "redirects the message's file, and stops once the message no longer carries it",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const { token, messageId, file } = yield* seedChatMessageLink();
      const inline = yield* sendPublicLinkRequest(fileUrl(token, file.id));
      const download = yield* sendPublicLinkRequest(fileUrl(token, file.id, "?download=1"));

      yield* db.teamMessageBoardPostComment.update({
        where: { id: messageId },
        data: { content: paragraphDocument("Thursday works") },
      });

      const removed = yield* sendPublicLinkRequest(fileUrl(token, file.id));

      for (const response of [inline, download]) {
        expect(response.status).toBe(302);
        expect(response.headers.get("location")).toBe(
          `https://aphrodite.cdn.reintersect.com/${file.objectUrl}`,
        );
        expect(response.headers.get("cache-control")).toBe("private, max-age=3000");
      }
      expect(removed.status).toBe(404);
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "refuses a file added to the message after the share and one that moved to another message",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const { token, teamId, messageId, targetId, file } = yield* seedChatMessageLink();
      const later = yield* seedMessageFile({
        messageId,
        teamId,
        fileName: "later.pdf",
        mimeType: "application/pdf",
      });
      const unlisted = yield* sendPublicLinkRequest(fileUrl(token, later.id));

      yield* db.fileUpload.update({
        where: { id: file.id },
        data: { commentId: targetId, locationId: targetId },
      });

      const moved = yield* sendPublicLinkRequest(fileUrl(token, file.id));

      expect(unlisted.status).toBe(404);
      expect(moved.status).toBe(404);
    }, Effect.provide(createPublicLinksTestLayer())),
  );
});

describe("public link file route for a chat conversation", () => {
  it.scoped(
    "serves a message's file while the message is there and stops once it is deleted",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const { token, answerId, file } = yield* seedChatConversationLink("whole");
      const live = yield* sendPublicLinkRequest(fileUrl(token, file.id));

      yield* db.teamMessageBoardPostComment.delete({ where: { id: answerId } });

      const deleted = yield* sendPublicLinkRequest(fileUrl(token, file.id));
      const page = yield* sendPublicLinkRequest(`/public-links/${token}`);

      expect(live.status).toBe(302);
      expect(deleted.status).toBe(404);
      expect(page.status).toBe(200);
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "stops serving a file once its message moves to another conversation",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const { token, teamId, answerId, file } = yield* seedChatConversationLink("whole");
      const elsewhere = yield* seedChatConversation({
        teamId,
        title: "Support rota",
        createdAt: minutesAfterBase(6),
      });

      yield* db.teamMessageBoardPostComment.update({
        where: { id: answerId },
        data: { postId: elsewhere },
      });

      const response = yield* sendPublicLinkRequest(fileUrl(token, file.id));

      expect(response.status).toBe(404);
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "stops serving a file once its message turns internal",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const { token, answerId, file } = yield* seedChatConversationLink("whole");

      yield* db.teamMessageBoardPostComment.update({
        where: { id: answerId },
        data: { internal: true },
      });

      const response = yield* sendPublicLinkRequest(fileUrl(token, file.id));

      expect(response.status).toBe(404);
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "serves no files for an outcome, which carries no messages",
    Effect.fn(function* () {
      const { token, file } = yield* seedChatConversationLink("outcome");

      const response = yield* sendPublicLinkRequest(fileUrl(token, file.id));

      expect(response.status).toBe(404);
    }, Effect.provide(createPublicLinksTestLayer())),
  );
});
