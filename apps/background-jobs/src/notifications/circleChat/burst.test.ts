import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
} from "@reintersect/database";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { circleChatClientMutators, circleChatSystemMutators } from "@reintersect/zero/mutations";
import { AUSTIN_CTX, BRUNO_CTX, FABIA_CTX, runMutator } from "@reintersect/zero/test";
import { Array, Effect, Order } from "effect";
import { MemoryFeatureGateOverride } from "#memory/flag";
import { scheduleChatBurstNotifications } from "#notifications/circleChat/burst";
import {
  CHAT_TEAM_ID,
  ChatNotificationsOff,
  ChatNotificationsTestLayer,
  fileIntoNewConversation,
  mentionDocument,
  sendChat,
} from "#notifications/circleChat/testFixtures";
import { NotificationsTest } from "#testFixtures/notifications";

const scheduledBursts = Effect.gen(function* () {
  const notifications = yield* NotificationsTest;

  const scheduled = yield* notifications.getScheduledNotifications;

  return Array.filter(scheduled, ({ id }) => id === "new-post-activity");
});

const seedConversation = Effect.gen(function* () {
  const question = yield* sendChat({
    ctx: BRUNO_CTX,
    content: textDocument("shall we ship the pricing page on friday?"),
  });
  const reply = yield* sendChat({
    ctx: FABIA_CTX,
    content: mentionDocument(AUSTIN_MEMBER_ID, " can you check the copy first?"),
    replyToMessageId: question,
  });
  const postId = yield* fileIntoNewConversation([question, reply]);
  const explicit = yield* sendChat({ ctx: AUSTIN_CTX, content: textDocument("on it"), postId });
  const unfiled = yield* sendChat({ ctx: AUSTIN_CTX, content: textDocument("lunch anyone?") });

  return { question, reply, postId, explicit, unfiled };
});

const fileInto = Effect.fn("test.fileInto")(function* (postId: string, messageId: string) {
  yield* runMutator(circleChatSystemMutators.applyStructuring, {
    args: {
      teamId: CHAT_TEAM_ID,
      requestKey: createId(),
      newConversations: [],
      placements: [{ messageId, conversation: postId }],
      cardUpdates: [],
      phaseChanges: [],
    },
    ctx: BRUNO_CTX,
  });
});

const readChatThrough = Effect.fn("test.readChatThrough")(function* (messageId: string) {
  const db = yield* PrismaService;

  const entry = yield* db.circleStreamEntry.findUniqueOrThrow({ where: { messageId } });

  yield* runMutator(circleChatClientMutators.markRead, {
    args: { teamId: CHAT_TEAM_ID, entryId: entry.id },
    ctx: FABIA_CTX,
  });
});

const fabiaReadState = (postId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamMessageBoardPostSubscriber.findFirstOrThrow({
      where: { postId, teamMember: { memberId: FABIA_MEMBER_ID } },
      select: { hasUnreadActivity: true, lastSeenActivityId: true },
    }),
  );

const newestReplyEvent = (postId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamMessageBoardPostEvent.findFirstOrThrow({
      where: { rootPostId: postId, kind: "reply" },
      orderBy: { id: "desc" },
      select: { id: true, replyId: true },
    }),
  );

describe("scheduleChatBurstNotifications", () => {
  it.effect(
    "bursts machine-filed messages once each and leaves out who was already told",
    () =>
      Effect.gen(function* () {
        const { question, reply, postId, explicit, unfiled } = yield* seedConversation;

        yield* scheduleChatBurstNotifications({
          teamId: CHAT_TEAM_ID,
          messageIds: [question, reply, explicit, unfiled],
        });

        const bursts = yield* scheduledBursts;
        const replyBurst = Array.findFirst(
          bursts,
          ({ idempotencyKey }) => idempotencyKey === reply,
        );

        expect(
          Array.sort(
            Array.map(bursts, ({ idempotencyKey }) => idempotencyKey),
            Order.string,
          ),
        ).toEqual(Array.sort([question, reply], Order.string));
        expect(replyBurst).toEqual(
          expect.objectContaining({
            value: expect.objectContaining({
              actorId: FABIA_MEMBER_ID,
              payload: expect.objectContaining({
                postId,
                replyId: reply,
                teamId: CHAT_TEAM_ID,
                excludedMemberIds: expect.arrayContaining([AUSTIN_MEMBER_ID, BRUNO_MEMBER_ID]),
              }),
            }),
          }),
        );
      }).pipe(
        Effect.locally(MemoryFeatureGateOverride, true),
        Effect.provide(ChatNotificationsTestLayer),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves a staged message out of the bursts",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { question, reply } = yield* seedConversation;

        yield* db.teamMessageBoardPostComment.update({
          where: { id: reply },
          data: { uploadStaged: true },
        });
        yield* scheduleChatBurstNotifications({
          teamId: CHAT_TEAM_ID,
          messageIds: [question, reply],
        });

        expect(Array.map(yield* scheduledBursts, ({ idempotencyKey }) => idempotencyKey)).toEqual([
          question,
        ]);
      }).pipe(
        Effect.locally(MemoryFeatureGateOverride, true),
        Effect.provide(ChatNotificationsTestLayer),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "schedules nothing while the notification switch is off",
    () =>
      Effect.gen(function* () {
        const { question, reply } = yield* seedConversation;

        yield* scheduleChatBurstNotifications({
          teamId: CHAT_TEAM_ID,
          messageIds: [question, reply],
        }).pipe(Effect.provide(ChatNotificationsOff));

        expect(yield* scheduledBursts).toEqual([]);
      }).pipe(
        Effect.locally(MemoryFeatureGateOverride, true),
        Effect.provide(ChatNotificationsTestLayer),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves a reader who passed the message before it was filed caught up, and flags one who hasn't",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.teamMember.updateMany({
          where: { teamId: CHAT_TEAM_ID, memberId: { in: [FABIA_MEMBER_ID, AUSTIN_MEMBER_ID] } },
          data: { notificationMode: "all", joinedAt: new Date() },
        });

        const question = yield* sendChat({
          ctx: BRUNO_CTX,
          content: textDocument("quick sync on availability this week?"),
        });

        yield* readChatThrough(question);

        const postId = yield* fileIntoNewConversation([question]);

        yield* scheduleChatBurstNotifications({ teamId: CHAT_TEAM_ID, messageIds: [question] });

        const unread = yield* db.teamMessageBoardPostSubscriber.findMany({
          where: { postId, hasUnreadActivity: true },
          select: { teamMember: { select: { memberId: true } } },
        });
        const unreadMemberIds = Array.map(unread, ({ teamMember }) => teamMember.memberId);

        expect(unreadMemberIds).toContain(AUSTIN_MEMBER_ID);
        expect(unreadMemberIds).not.toContain(FABIA_MEMBER_ID);
      }).pipe(
        Effect.locally(MemoryFeatureGateOverride, true),
        Effect.provide(ChatNotificationsTestLayer),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "clears a reader flagged by filing once the chat is read past the filed message",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.teamMember.updateMany({
          where: { teamId: CHAT_TEAM_ID, memberId: FABIA_MEMBER_ID },
          data: { notificationMode: "all", joinedAt: new Date() },
        });

        const first = yield* sendChat({
          ctx: BRUNO_CTX,
          content: textDocument("quick sync on availability this week?"),
        });
        const postId = yield* fileIntoNewConversation([first]);

        yield* scheduleChatBurstNotifications({ teamId: CHAT_TEAM_ID, messageIds: [first] });

        expect(yield* fabiaReadState(postId)).toMatchObject({ hasUnreadActivity: true });

        yield* readChatThrough(first);

        const firstEvent = yield* newestReplyEvent(postId);

        expect(yield* fabiaReadState(postId)).toStrictEqual({
          hasUnreadActivity: false,
          lastSeenActivityId: firstEvent.id,
        });

        const second = yield* sendChat({
          ctx: BRUNO_CTX,
          content: textDocument("thursday afternoon works for me"),
        });

        yield* fileInto(postId, second);
        yield* scheduleChatBurstNotifications({ teamId: CHAT_TEAM_ID, messageIds: [second] });

        expect(yield* fabiaReadState(postId)).toStrictEqual({
          hasUnreadActivity: true,
          lastSeenActivityId: firstEvent.id,
        });

        yield* readChatThrough(second);

        const secondEvent = yield* newestReplyEvent(postId);

        expect(secondEvent.replyId).toBe(second);

        expect(yield* fabiaReadState(postId)).toStrictEqual({
          hasUnreadActivity: false,
          lastSeenActivityId: secondEvent.id,
        });
      }).pipe(
        Effect.locally(MemoryFeatureGateOverride, true),
        Effect.provide(ChatNotificationsTestLayer),
      ),
    { timeout: 60_000 },
  );
});
