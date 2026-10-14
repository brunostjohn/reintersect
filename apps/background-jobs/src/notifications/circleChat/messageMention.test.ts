import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID, PrismaService } from "@reintersect/database";
import { NotificationKeys } from "@reintersect/effect/schema";
import { S3TestLayer } from "@reintersect/effect/test";
import { circleChatClientMutators } from "@reintersect/zero/mutations";
import { BRUNO_CTX, FABIA_CTX, runMutator } from "@reintersect/zero/test";
import { Effect, Layer } from "effect";
import { createChatMentionNotification } from "#notifications/circleChat/messageMention";
import {
  CHAT_TEAM_ID,
  ChatNotificationsTestLayer,
  mentionDocument,
  sendChat,
} from "#notifications/circleChat/testFixtures";
import { resolveCommentMentionRecipients } from "#notifications/personMentionedInComment";

describe("mentions in unfiled chat messages", () => {
  it.effect(
    "reach the circle member and open the message in the chat",
    () =>
      Effect.gen(function* () {
        const messageId = yield* sendChat({
          ctx: FABIA_CTX,
          content: mentionDocument(BRUNO_MEMBER_ID, " can you send the wordmark files?"),
        });

        expect(
          yield* resolveCommentMentionRecipients({
            commentId: messageId,
            mentionedMemberId: BRUNO_MEMBER_ID,
            actorId: FABIA_MEMBER_ID,
          }),
        ).toEqual([BRUNO_MEMBER_ID]);

        const notification = yield* createChatMentionNotification({
          commentId: messageId,
          mentionedMemberId: BRUNO_MEMBER_ID,
          actorId: FABIA_MEMBER_ID,
        });

        expect(notification.subject).toMatch(/^Fabia mentioned you in /);
        expect(notification.body).toContain("can you send the wordmark files?");
        expect(notification.redirectUrl).toContain(`/circles/all-hands#chat-${messageId}`);
        expect(notification.readKeys).toEqual([NotificationKeys.chatMessage(messageId)]);
        expect(notification.deleteKeys).toEqual([
          NotificationKeys.team(CHAT_TEAM_ID),
          NotificationKeys.reply(messageId),
        ]);
        expect(notification.data).toMatchObject({ workflow: "person-mentioned", messageId });
      }).pipe(Effect.provide(Layer.merge(ChatNotificationsTestLayer, S3TestLayer))),
    { timeout: 60_000 },
  );

  it.effect(
    "skip a member who already read the chat past the message",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const messageId = yield* sendChat({
          ctx: FABIA_CTX,
          content: mentionDocument(BRUNO_MEMBER_ID, " can you send the wordmark files?"),
        });
        const entry = yield* db.circleStreamEntry.findUniqueOrThrow({ where: { messageId } });

        yield* runMutator(circleChatClientMutators.markRead, {
          args: { teamId: CHAT_TEAM_ID, entryId: entry.id },
          ctx: BRUNO_CTX,
        });

        expect(
          yield* resolveCommentMentionRecipients({
            commentId: messageId,
            mentionedMemberId: BRUNO_MEMBER_ID,
            actorId: FABIA_MEMBER_ID,
          }),
        ).toEqual([]);
      }).pipe(Effect.provide(ChatNotificationsTestLayer)),
    { timeout: 60_000 },
  );
});
