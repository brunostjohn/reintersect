import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID, PrismaService } from "@reintersect/database";
import { activitySubjectKey, NotificationKeys } from "@reintersect/effect/schema";
import { AnalyticsTestLayer, S3TestLayer, WebPushTestLayer } from "@reintersect/effect/test";
import { CircleChatFlag, circleChatClientMutators } from "@reintersect/zero/mutations";
import { BRUNO_CTX, FABIA_CTX, runMutator } from "@reintersect/zero/test";
import { Effect, Layer } from "effect";
import { recordNotificationSignals } from "#activity/notificationSignals";
import { commentMentionSignals } from "#activity/signals/messageKinds";
import { createNotifications } from "#lib/notifications/util";
import { settleSeenChatMessageNotifications } from "#notifications/circleChat/seen";
import {
  CHAT_TEAM_ID,
  ChatNotificationsTestLayer,
  mentionDocument,
  sendChat,
} from "#notifications/circleChat/testFixtures";

const MENTION = "person-mentioned-in-comment";

const FlagOn = Layer.succeed(
  CircleChatFlag,
  CircleChatFlag.of({ isEnabled: () => Effect.succeed(true) }),
);

const SeenTestLayer = Layer.mergeAll(
  ChatNotificationsTestLayer,
  AnalyticsTestLayer,
  S3TestLayer,
  WebPushTestLayer,
);

const mentionBruno = Effect.fn("test.mentionBruno")(function* (messageId: string) {
  const signals = yield* commentMentionSignals({
    payload: { commentId: messageId },
    context: {},
    memberIds: [BRUNO_MEMBER_ID],
  });

  yield* recordNotificationSignals(signals).pipe(Effect.provide(FlagOn));

  return yield* createNotifications([BRUNO_MEMBER_ID], {
    notificationType: MENTION,
    tags: ["circles", "chat", "mentions"],
    deleteKeys: [NotificationKeys.team(CHAT_TEAM_ID), NotificationKeys.reply(messageId)],
    readKeys: [NotificationKeys.chatMessage(messageId)],
    subject: "Fabia mentioned you",
    body: "can you send the wordmark files?",
    data: {
      workflow: "person-mentioned",
      circleId: CHAT_TEAM_ID,
      messageId,
      replyId: messageId,
      actor: { id: FABIA_MEMBER_ID },
    },
  });
});

const brunosMention = (messageId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const row = yield* db.notification.findFirstOrThrow({
      where: { memberId: BRUNO_MEMBER_ID, notificationType: MENTION },
      select: { isRead: true },
    });
    const item = yield* db.activityItem.findUniqueOrThrow({
      where: {
        memberId_subjectKey: {
          memberId: BRUNO_MEMBER_ID,
          subjectKey: activitySubjectKey("chatMessage", messageId),
        },
      },
      select: { state: true, reason: true },
    });

    return { isRead: row.isRead, state: item.state, reason: item.reason };
  });

describe("chat notifications that land after the reader saw the message", () => {
  it.effect(
    "keeps the row read and marks the notification read when the read marker passed the message first",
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

        const rows = yield* mentionBruno(messageId);

        expect(yield* brunosMention(messageId)).toStrictEqual({
          isRead: false,
          state: "seen",
          reason: "mentioned",
        });

        yield* settleSeenChatMessageNotifications({ rows, messageId }).pipe(Effect.provide(FlagOn));

        expect(yield* brunosMention(messageId)).toMatchObject({ isRead: true, state: "seen" });
      }).pipe(Effect.provide(SeenTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves a mention the reader hasn't reached yet",
    () =>
      Effect.gen(function* () {
        const messageId = yield* sendChat({
          ctx: FABIA_CTX,
          content: mentionDocument(BRUNO_MEMBER_ID, " can you send the wordmark files?"),
        });
        const rows = yield* mentionBruno(messageId);

        yield* settleSeenChatMessageNotifications({ rows, messageId }).pipe(Effect.provide(FlagOn));

        expect(yield* brunosMention(messageId)).toStrictEqual({
          isRead: false,
          state: "new",
          reason: "mentioned",
        });
      }).pipe(Effect.provide(SeenTestLayer)),
    { timeout: 60_000 },
  );
});
