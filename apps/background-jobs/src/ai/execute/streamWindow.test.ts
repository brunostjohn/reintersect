import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Option } from "effect";
import { Audience } from "#ai/tools/audience";
import {
  minute,
  seedCardConversation,
  seedChatMessage,
  seedToolCircle,
  TOOL_CIRCLE,
} from "#ai/tools/circleChatToolFixtures";
import { EXECUTE_BRIEF_STREAM_WINDOW_MESSAGES } from "./budget";
import { loadPostBrief } from "./postBrief";
import { loadStreamWindow } from "./streamWindow";

const TEST_TIMEOUT = { timeout: 60_000 };

const VIEWER = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

const READER = { audience: Audience.Caller(), viewer: VIEWER };

const AS_OF = minute(500);

const MENTION_AT = 30;

const seedMentionedChat = Effect.gen(function* () {
  yield* seedToolCircle;
  yield* seedCardConversation({ id: "pricing", title: "Pricing page", lastMessageAt: minute(40) });
  yield* Effect.forEach(Array.range(1, 20), (index) =>
    seedChatMessage({
      id: `chat-${index}`,
      text: `Chat line ${index}`,
      at: minute(index),
      authorId: index % 2 === 0 ? FABIA_MEMBER_ID : BRUNO_MEMBER_ID,
      postId: index % 3 === 0 ? "pricing" : undefined,
      replyToMessageId: index === 20 ? "chat-19" : undefined,
    }),
  );
  yield* seedChatMessage({
    id: "mention",
    text: "@Reintersect what did we land on?",
    at: minute(MENTION_AT),
    postId: "pricing",
  });
  yield* seedChatMessage({ id: "after", text: "Later chatter", at: minute(MENTION_AT + 1) });
});

describe("loadStreamWindow", () => {
  it.effect(
    "keeps relational uploads in attachment-only and mixed messages without duplicating assets",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedToolCircle;
        yield* seedChatMessage({ id: "attachment-only", text: "", at: minute(1) });
        yield* seedChatMessage({ id: "mixed-attachments", text: "See the uploads", at: minute(2) });
        yield* db.teamMessageBoardPostComment.update({
          where: { id: "mixed-attachments" },
          data: {
            content: {
              type: "doc",
              content: [
                { type: "paragraph", content: [{ type: "text", text: "See the uploads" }] },
                { type: "image", attrs: { id: "mixed-attachments-image", title: "image.png" } },
              ],
            },
          },
        });
        yield* db.fileUpload.createMany({
          data: Array.flatMap(["attachment-only", "mixed-attachments"], (commentId) =>
            Array.map(
              [
                { kind: "image", fileName: "image.png", mimeType: "image/png" },
                { kind: "video", fileName: "video.mp4", mimeType: "video/mp4" },
                { kind: "file", fileName: "notes.pdf", mimeType: "application/pdf" },
              ],
              ({ kind, ...file }) => ({
                ...file,
                id: `${commentId}-${kind}`,
                commentId,
                fileSize: 1024,
                memberId: BRUNO_MEMBER_ID,
                teamId: TOOL_CIRCLE.id,
                bucket: "test",
                objectUrl: `https://files.example.com/${file.fileName}`,
                status: "Uploaded" as const,
              }),
            ),
          ),
        });
        yield* seedChatMessage({ id: "mention", text: "@Reintersect help", at: minute(3) });

        const window = yield* loadStreamWindow({
          asOf: AS_OF,
          messageId: "mention",
          sharedRepliesOnly: false,
          teamId: TOOL_CIRCLE.id,
          ...READER,
        });

        expect(Array.map(window, ({ id }) => id)).toEqual(["attachment-only", "mixed-attachments"]);
        for (const message of window) {
          expect(message.body).toContain(
            `<Image assetId="${message.id}-image" title="image.png" />`,
          );
          expect(message.body).toContain(
            `<Video assetId="${message.id}-video" title="video.mp4" />`,
          );
          expect(message.body).toContain(
            `<FileDownload attachmentId="${message.id}-file" label="notes.pdf" mime="application/pdf" size="1 KB" />`,
          );
          expect(message.body.match(/<Image /g)).toHaveLength(1);
        }
        expect(window[1].body).toContain("See the uploads");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "reads the chat just before the mention, filed or not, oldest first",
    () =>
      Effect.gen(function* () {
        yield* seedMentionedChat;

        const window = yield* loadStreamWindow({
          asOf: AS_OF,
          messageId: "mention",
          sharedRepliesOnly: false,
          teamId: TOOL_CIRCLE.id,
          ...READER,
        });

        expect(window).toHaveLength(EXECUTE_BRIEF_STREAM_WINDOW_MESSAGES);
        expect(Array.map(window, ({ id }) => id)).toEqual(
          Array.map(Array.range(6, 20), (index) => `chat-${index}`),
        );
        expect(Array.map(window, ({ conversationId }) => conversationId).slice(0, 3)).toEqual([
          "pricing",
          null,
          null,
        ]);
        expect(Array.map(window, ({ body }) => body).slice(0, 2)).toEqual([
          "Chat line 6",
          "Chat line 7",
        ]);
        expect(Array.map(window, ({ replyTo }) => Option.getOrNull(replyTo))).toEqual([
          ...Array.replicate(null, EXECUTE_BRIEF_STREAM_WINDOW_MESSAGES - 1),
          { id: "chat-19", author: expect.stringContaining("Bruno"), excerpt: "Chat line 19" },
        ]);
        expect(window.at(-1)?.author).toContain("Fabia");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "leaves internal messages out for a connected circle",
    () =>
      Effect.gen(function* () {
        yield* seedToolCircle;
        yield* seedChatMessage({ id: "shared", text: "Shared line", at: minute(1) });
        yield* seedChatMessage({
          id: "internal",
          text: "Internal margin",
          at: minute(2),
          internal: true,
        });
        yield* seedChatMessage({ id: "mention", text: "@Reintersect help", at: minute(3) });

        const window = yield* loadStreamWindow({
          asOf: AS_OF,
          messageId: "mention",
          sharedRepliesOnly: true,
          teamId: TOOL_CIRCLE.id,
          ...READER,
        });

        expect(Array.map(window, ({ id }) => id)).toEqual(["shared"]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "is empty for a reply that never went through the chat",
    () =>
      Effect.gen(function* () {
        yield* seedMentionedChat;
        yield* seedChatMessage({
          id: "board-reply",
          text: "Board reply",
          at: minute(35),
          postId: "pricing",
          inStream: false,
        });

        const window = yield* loadStreamWindow({
          asOf: AS_OF,
          messageId: "board-reply",
          sharedRepliesOnly: false,
          teamId: TOOL_CIRCLE.id,
          ...READER,
        });

        expect(window).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );
});

describe("loadPostBrief for a chat mention", () => {
  it.effect(
    "carries where it stands, the opening message, the newest replies and the chat before the mention",
    () =>
      Effect.gen(function* () {
        yield* seedMentionedChat;

        const brief = yield* loadPostBrief({
          owner: { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID },
          postId: "pricing",
          asOf: AS_OF,
          focusReplyId: "mention",
          requesterMemberId: BRUNO_MEMBER_ID,
          streamWindowBefore: "mention",
        });

        expect(brief).toContain("## Conversation\n\nPricing page");
        expect(brief).toContain("## Where it stands");
        const [chat = "", replies = ""] = brief.split("## Replies (");

        expect(brief).toContain("## Circle chat before the request");
        expect(chat).toMatch(/\(chat-20[,)]/u);
        expect(chat).not.toMatch(/\(chat-5[,)]/u);
        expect(brief).not.toContain("Later chatter");
        expect(brief).toContain("## Replies (7 of 7 as of the request)");
        expect(replies).toMatch(/\(chat-3[,)]/u);
        expect(replies).toMatch(/\(mention[,)]/u);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "leaves a reply still uploading out of the replies and their count",
    () =>
      Effect.gen(function* () {
        yield* seedMentionedChat;
        yield* seedChatMessage({
          id: "staged",
          text: "Staged pricing deck",
          at: minute(MENTION_AT - 1),
          authorId: FABIA_MEMBER_ID,
          postId: "pricing",
          uploadStaged: true,
        });

        const brief = yield* loadPostBrief({
          owner: { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID },
          postId: "pricing",
          asOf: AS_OF,
          focusReplyId: "mention",
          requesterMemberId: BRUNO_MEMBER_ID,
          streamWindowBefore: "mention",
        });

        expect(brief).toContain("## Replies (7 of 7 as of the request)");
        expect(brief).not.toContain("Staged pricing deck");
        expect(brief).not.toMatch(/\(staged[,)]/u);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );
});
