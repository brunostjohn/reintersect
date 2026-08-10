import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { messageClientMutators } from "@reintersect/zero/mutations";
import { Effect, Exit, Option } from "effect";
import {
  createAllDbsLayer,
  expectParseError,
  MockConfigProvider,
  runMutator,
  validParagraphContent,
} from "#__test__/index";
import { messageServerMutators } from "#mutations/server/message";

const ctx = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

describe("[zero.server] message.delete", () => {
  it.effect(
    "should fail with invalid CUID for id",
    Effect.fn(
      function* () {
        const result = yield* runMutator(messageServerMutators.delete, {
          args: { id: "not-a-valid-cuid" },
          ctx,
        }).pipe(Effect.exit);

        expectParseError(result, "Invalid cuid2 ID");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should successfully delete a message",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = createId();

        yield* runMutator(messageClientMutators.create, {
          args: {
            id,
            content: validParagraphContent,
            toMemberId: FABIA_MEMBER_ID,
            createdAt: Date.now(),
            conversationId: createId(),
            reverseConversationId: createId(),
          },
          ctx,
        });

        const result = yield* runMutator(messageServerMutators.delete, {
          args: { id },
          ctx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const deleted = yield* db.memberChatMessage
          .findFirst({ where: { id } })
          .pipe(Effect.map(Option.fromNullable));

        expect(Option.isNone(deleted)).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "decrements both conversation rows and the recipient's unread on delete",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = createId();
        const conversationId = createId();
        const reverseConversationId = createId();

        yield* runMutator(messageClientMutators.create, {
          args: {
            id,
            content: validParagraphContent,
            toMemberId: FABIA_MEMBER_ID,
            createdAt: Date.now(),
            conversationId,
            reverseConversationId,
          },
          ctx,
        });

        const recipientRow = { fromMemberId: BRUNO_MEMBER_ID, toMemberId: FABIA_MEMBER_ID };
        const senderRow = { fromMemberId: FABIA_MEMBER_ID, toMemberId: BRUNO_MEMBER_ID };
        const countsOf = (pair: { fromMemberId: string; toMemberId: string }) =>
          db.memberChatConversation
            .findFirst({
              where: pair,
              select: { unreadCount: true, messageCount: true, eventCount: true },
            })
            .pipe(Effect.andThen(Option.fromNullable));

        const recipientBefore = yield* countsOf(recipientRow);
        const senderBefore = yield* countsOf(senderRow);
        expect(recipientBefore.unreadCount).toBeGreaterThan(0);

        yield* runMutator(messageServerMutators.delete, { args: { id }, ctx });

        const recipientAfter = yield* countsOf(recipientRow);
        const senderAfter = yield* countsOf(senderRow);
        expect(recipientAfter.messageCount).toBe(recipientBefore.messageCount - 1);
        expect(recipientAfter.eventCount).toBe(recipientBefore.eventCount - 1);
        expect(recipientAfter.unreadCount).toBe(recipientBefore.unreadCount - 1);
        expect(senderAfter.messageCount).toBe(senderBefore.messageCount - 1);
        expect(senderAfter.eventCount).toBe(senderBefore.eventCount - 1);
        expect(senderAfter.unreadCount).toBe(senderBefore.unreadCount);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "keeps unread untouched when deleting a message the recipient already read",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const olderReadMessageId = createId();
        const readMessageId = createId();
        const unreadMessageId = createId();
        const conversationId = createId();
        const reverseConversationId = createId();
        const baseTime = Date.now();

        yield* runMutator(messageClientMutators.create, {
          args: {
            id: olderReadMessageId,
            content: validParagraphContent,
            toMemberId: FABIA_MEMBER_ID,
            createdAt: baseTime,
            conversationId,
            reverseConversationId,
          },
          ctx,
        });

        yield* runMutator(messageClientMutators.create, {
          args: {
            id: readMessageId,
            content: validParagraphContent,
            toMemberId: FABIA_MEMBER_ID,
            createdAt: baseTime + 1000,
            conversationId,
            reverseConversationId,
          },
          ctx,
        });

        yield* db.memberChatConversation.updateMany({
          where: { fromMemberId: BRUNO_MEMBER_ID, toMemberId: FABIA_MEMBER_ID },
          data: { lastReadMessageId: readMessageId, unreadCount: 0 },
        });

        yield* runMutator(messageServerMutators.delete, {
          args: { id: readMessageId },
          ctx,
        });

        const recipientAfterWatermarkDelete = yield* db.memberChatConversation
          .findFirst({
            where: { fromMemberId: BRUNO_MEMBER_ID, toMemberId: FABIA_MEMBER_ID },
            select: { lastReadMessageId: true, unreadCount: true },
          })
          .pipe(Effect.andThen(Option.fromNullable));
        expect(recipientAfterWatermarkDelete.lastReadMessageId).toBe(olderReadMessageId);
        expect(recipientAfterWatermarkDelete.unreadCount).toBe(0);

        yield* runMutator(messageClientMutators.create, {
          args: {
            id: unreadMessageId,
            content: validParagraphContent,
            toMemberId: FABIA_MEMBER_ID,
            createdAt: baseTime + 2000,
            conversationId,
            reverseConversationId,
          },
          ctx,
        });

        yield* runMutator(messageServerMutators.delete, {
          args: { id: olderReadMessageId },
          ctx,
        });

        const recipientAfterOlderDelete = yield* db.memberChatConversation
          .findFirst({
            where: { fromMemberId: BRUNO_MEMBER_ID, toMemberId: FABIA_MEMBER_ID },
            select: { unreadCount: true },
          })
          .pipe(Effect.andThen(Option.fromNullable));
        expect(recipientAfterOlderDelete.unreadCount).toBe(1);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
