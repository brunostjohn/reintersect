import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID, PrismaService } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { CIRCLE_AGENT_ACTOR_ID, NotificationKeys } from "@reintersect/effect/schema";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { circleAgentMutators, circleChatClientMutators } from "@reintersect/zero/mutations";
import { BRUNO_CTX, FABIA_CTX, runMutator } from "@reintersect/zero/test";
import { Effect } from "effect";
import { MemoryFeatureGateOverride } from "#memory/flag";
import { ChatInlineReplyNotification } from "#notifications/circleChat/inlineReply";
import { scheduleChatInlineReply } from "#notifications/circleChat/inlineReplyScheduling";
import { chatMessageKeys, loadChatMessage } from "#notifications/circleChat/message";
import {
  CHAT_TEAM_ID,
  ChatNotificationsOff,
  ChatNotificationsTestLayer,
  fileIntoNewConversation,
  mentionDocument,
  sendChat,
} from "#notifications/circleChat/testFixtures";
import { resolveCommentMentionRecipients } from "#notifications/personMentionedInComment";
import { NotificationsTest } from "#testFixtures/notifications";

const seedReplies = Effect.gen(function* () {
  const question = yield* sendChat({
    ctx: BRUNO_CTX,
    content: textDocument("shall we ship the pricing page on friday?"),
  });
  const reply = yield* sendChat({
    ctx: FABIA_CTX,
    content: textDocument("friday works"),
    replyToMessageId: question,
  });
  const mentioning = yield* sendChat({
    ctx: FABIA_CTX,
    content: mentionDocument(BRUNO_MEMBER_ID, " friday works, I'll book the room"),
    replyToMessageId: question,
  });
  const own = yield* sendChat({
    ctx: BRUNO_CTX,
    content: textDocument("and the launch email"),
    replyToMessageId: question,
  });

  return { question, reply, mentioning, own };
});

const answerBrunoInline = Effect.fn("test.answerBrunoInline")(function* (content: JSONContent) {
  const question = yield* sendChat({
    ctx: BRUNO_CTX,
    content: textDocument("can someone check why the deploy failed?"),
  });
  const postId = yield* fileIntoNewConversation([question]);
  const answer = createId();
  const createdAt = Date.now();

  yield* runMutator(circleAgentMutators.postReply, {
    args: {
      id: answer,
      postId,
      repliesToId: null,
      replyToMessageId: question,
      content,
      createdAt,
      eventId: createUlid(createdAt),
    },
    ctx: BRUNO_CTX,
  });

  return answer;
});

describe("chat inline replies", () => {
  it.effect(
    "tells the author of the message unless a mention in the reply already did",
    () =>
      Effect.gen(function* () {
        const notifications = yield* NotificationsTest;

        const { reply, mentioning, own } = yield* seedReplies;

        expect(
          yield* scheduleChatInlineReply({
            actorId: FABIA_MEMBER_ID,
            commentId: reply,
            mentionedMemberIds: [],
          }),
        ).toEqual([BRUNO_MEMBER_ID]);
        expect(
          yield* scheduleChatInlineReply({
            actorId: FABIA_MEMBER_ID,
            commentId: mentioning,
            mentionedMemberIds: [BRUNO_MEMBER_ID],
          }),
        ).toEqual([]);
        expect(
          yield* scheduleChatInlineReply({
            actorId: BRUNO_MEMBER_ID,
            commentId: own,
            mentionedMemberIds: [],
          }),
        ).toEqual([]);
        expect(yield* notifications.getScheduledNotifications).toEqual([
          {
            id: "chat-inline-reply",
            payload: { messageId: reply, recipientMemberId: BRUNO_MEMBER_ID },
            actorId: FABIA_MEMBER_ID,
            idempotencyKey: `${reply}-${BRUNO_MEMBER_ID}`,
            options: {},
          },
        ]);
        expect(
          yield* ChatInlineReplyNotification.membersToNotify(
            { messageId: reply, recipientMemberId: BRUNO_MEMBER_ID },
            { actorId: FABIA_MEMBER_ID },
          ),
        ).toEqual([BRUNO_MEMBER_ID]);
      }).pipe(
        Effect.locally(MemoryFeatureGateOverride, true),
        Effect.provide(ChatNotificationsTestLayer),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "stays quiet while the notification switch is off",
    () =>
      Effect.gen(function* () {
        const notifications = yield* NotificationsTest;

        const { reply } = yield* seedReplies;

        expect(
          yield* scheduleChatInlineReply({
            actorId: FABIA_MEMBER_ID,
            commentId: reply,
            mentionedMemberIds: [],
          }).pipe(Effect.provide(ChatNotificationsOff)),
        ).toEqual([]);
        expect(yield* notifications.getScheduledNotifications).toEqual([]);
      }).pipe(
        Effect.locally(MemoryFeatureGateOverride, true),
        Effect.provide(ChatNotificationsTestLayer),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "carries a read key for the reply message, and its conversation once filed",
    () =>
      Effect.gen(function* () {
        const { question, reply } = yield* seedReplies;

        const unfiled = yield* loadChatMessage({ messageId: reply, actorId: FABIA_MEMBER_ID });

        expect(chatMessageKeys(unfiled).readKeys).toEqual([NotificationKeys.chatMessage(reply)]);

        const postId = yield* fileIntoNewConversation([question, reply]);
        const filed = yield* loadChatMessage({ messageId: reply, actorId: FABIA_MEMBER_ID });

        expect(chatMessageKeys(filed).readKeys).toEqual([
          NotificationKeys.chatMessage(reply),
          NotificationKeys.post(postId),
        ]);
      }).pipe(
        Effect.locally(MemoryFeatureGateOverride, true),
        Effect.provide(ChatNotificationsTestLayer),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "skips an author who already read the chat past the reply",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { reply } = yield* seedReplies;
        const entry = yield* db.circleStreamEntry.findUniqueOrThrow({
          where: { messageId: reply },
        });

        yield* runMutator(circleChatClientMutators.markRead, {
          args: { teamId: CHAT_TEAM_ID, entryId: entry.id },
          ctx: BRUNO_CTX,
        });

        expect(
          yield* ChatInlineReplyNotification.membersToNotify(
            { messageId: reply, recipientMemberId: BRUNO_MEMBER_ID },
            { actorId: FABIA_MEMBER_ID },
          ),
        ).toEqual([]);
      }).pipe(
        Effect.locally(MemoryFeatureGateOverride, true),
        Effect.provide(ChatNotificationsTestLayer),
      ),
    { timeout: 60_000 },
  );
});

describe("Reintersect's inline answers", () => {
  it.effect(
    "tell the member who asked exactly once, even when the answer names them",
    () =>
      Effect.gen(function* () {
        const notifications = yield* NotificationsTest;

        const plain = yield* answerBrunoInline(
          textDocument("The deploy failed on the migration step."),
        );
        const naming = yield* answerBrunoInline(
          mentionDocument(BRUNO_MEMBER_ID, " needs to connect a model in Settings first."),
        );

        expect(
          yield* scheduleChatInlineReply({
            actorId: CIRCLE_AGENT_ACTOR_ID,
            commentId: plain,
            mentionedMemberIds: [],
          }),
        ).toEqual([BRUNO_MEMBER_ID]);
        expect(
          yield* scheduleChatInlineReply({
            actorId: CIRCLE_AGENT_ACTOR_ID,
            commentId: naming,
            mentionedMemberIds: [BRUNO_MEMBER_ID],
          }),
        ).toEqual([BRUNO_MEMBER_ID]);
        expect(
          yield* resolveCommentMentionRecipients({
            commentId: naming,
            mentionedMemberId: BRUNO_MEMBER_ID,
            actorId: CIRCLE_AGENT_ACTOR_ID,
          }),
        ).toEqual([]);
        expect(yield* notifications.getScheduledNotifications).toEqual([
          {
            id: "chat-inline-reply",
            payload: { messageId: plain, recipientMemberId: BRUNO_MEMBER_ID },
            actorId: CIRCLE_AGENT_ACTOR_ID,
            idempotencyKey: `${plain}-${BRUNO_MEMBER_ID}`,
            options: {},
          },
          {
            id: "chat-inline-reply",
            payload: { messageId: naming, recipientMemberId: BRUNO_MEMBER_ID },
            actorId: CIRCLE_AGENT_ACTOR_ID,
            idempotencyKey: `${naming}-${BRUNO_MEMBER_ID}`,
            options: {},
          },
        ]);
        expect(
          yield* ChatInlineReplyNotification.membersToNotify(
            { messageId: naming, recipientMemberId: BRUNO_MEMBER_ID },
            { actorId: CIRCLE_AGENT_ACTOR_ID },
          ),
        ).toEqual([BRUNO_MEMBER_ID]);
      }).pipe(
        Effect.locally(MemoryFeatureGateOverride, true),
        Effect.provide(ChatNotificationsTestLayer),
      ),
    { timeout: 60_000 },
  );
});
