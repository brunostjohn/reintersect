import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect, Exit, Option } from "effect";
import { NoSuchElementException } from "effect/Cause";
import { createAllDbsLayer, runMutator, validParagraphContent } from "#__test__/index";
import { NotAllowedException } from "#effect/errors";
import { messageClientMutators } from "#mutations/index";

const ctx = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

interface CreateMessageOptions {
  createdAt?: number;
  id?: string;
  toMemberId?: string;
}

const createMessage = (overrides?: CreateMessageOptions) => {
  const id = overrides?.id ?? createId();
  return {
    id,
    args: {
      id,
      content: validParagraphContent,
      toMemberId: overrides?.toMemberId ?? FABIA_MEMBER_ID,
      createdAt: overrides?.createdAt ?? Date.now(),
      conversationId: createId(),
      reverseConversationId: createId(),
    },
  };
};

describe("[zero.client] message.create", () => {
  it.effect(
    "should keep self-message counters on one conversation",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const { id, args } = createMessage({ toMemberId: BRUNO_MEMBER_ID });

        const result = yield* runMutator(messageClientMutators.create, { args, ctx }).pipe(
          Effect.exit,
        );
        const message = yield* db.memberChatMessage.findUnique({ where: { id } });
        const conversations = yield* db.memberChatConversation.findMany({
          where: { fromMemberId: BRUNO_MEMBER_ID, toMemberId: BRUNO_MEMBER_ID },
        });

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(message).not.toBeNull();
        expect(conversations).toHaveLength(1);
        expect(conversations[0]).toMatchObject({
          unreadCount: 0,
          messageCount: 1,
          eventCount: 1,
        });

        yield* runMutator(messageClientMutators.delete, { args: { id }, ctx });

        const afterDelete = yield* db.memberChatConversation.findUniqueOrThrow({
          where: {
            fromMemberId_toMemberId: {
              fromMemberId: BRUNO_MEMBER_ID,
              toMemberId: BRUNO_MEMBER_ID,
            },
          },
        });
        const repeatedDelete = yield* runMutator(messageClientMutators.delete, {
          args: { id },
          ctx,
        }).pipe(Effect.exit);

        expect(afterDelete).toMatchObject({ unreadCount: 0, messageCount: 0, eventCount: 0 });
        expect(repeatedDelete).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should derive a monotonic tail before unread deletion checks",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const requestedCreatedAt = Date.now();
        const first = createMessage({ createdAt: requestedCreatedAt });
        const second = createMessage({ createdAt: requestedCreatedAt });

        yield* runMutator(messageClientMutators.create, { args: first.args, ctx });
        yield* runMutator(messageClientMutators.readMessages, {
          args: { fromMemberId: BRUNO_MEMBER_ID },
          ctx: {
            memberId: FABIA_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: FABIA_USER_ID,
          },
        });
        yield* runMutator(messageClientMutators.create, { args: second.args, ctx });

        const firstMessage = yield* db.memberChatMessage.findUniqueOrThrow({
          where: { id: first.id },
        });
        const secondMessage = yield* db.memberChatMessage.findUniqueOrThrow({
          where: { id: second.id },
        });

        yield* runMutator(messageClientMutators.delete, { args: { id: second.id }, ctx });

        const conversation = yield* db.memberChatConversation.findUniqueOrThrow({
          where: {
            fromMemberId_toMemberId: {
              fromMemberId: BRUNO_MEMBER_ID,
              toMemberId: FABIA_MEMBER_ID,
            },
          },
        });

        expect(secondMessage.createdAt.getTime()).toBeGreaterThan(firstMessage.createdAt.getTime());
        expect(conversation.unreadCount).toBe(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] message.edit", () => {
  it.effect(
    "should edit own message content and set editedAt",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const { id, args } = createMessage();

        yield* runMutator(messageClientMutators.create, { args, ctx });

        const updatedContent = {
          type: "doc",
          content: [{ type: "paragraph", content: [{ type: "text", text: "Edited message" }] }],
        };

        const editResult = yield* runMutator(messageClientMutators.edit, {
          args: { id, content: updatedContent },
          ctx,
        }).pipe(Effect.exit);

        expect(editResult).toStrictEqual(Exit.succeed(undefined));

        const edited = yield* db.memberChatMessage
          .findFirst({ where: { id } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(edited.content).toEqual(updatedContent);
        expect(edited.editedAt).not.toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail when editing another member's message",
    Effect.fn(
      function* () {
        const { id, args } = createMessage();

        yield* runMutator(messageClientMutators.create, { args, ctx });

        const editResult = yield* runMutator(messageClientMutators.edit, {
          args: { id, content: validParagraphContent },
          ctx: { ...ctx, memberId: FABIA_MEMBER_ID },
        }).pipe(Effect.exit);

        expect(editResult).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: "You can only modify your own messages" })),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail when editing a non-existent message",
    Effect.fn(
      function* () {
        const editResult = yield* runMutator(messageClientMutators.edit, {
          args: { id: createId(), content: validParagraphContent },
          ctx,
        }).pipe(Effect.exit);

        expect(editResult).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail when a deactivated sender edits through a stale session",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const { id, args } = createMessage();

        yield* runMutator(messageClientMutators.create, { args, ctx });
        yield* db.member.update({
          where: { id: BRUNO_MEMBER_ID },
          data: { deactivated: true },
        });

        const editResult = yield* runMutator(messageClientMutators.edit, {
          args: { id, content: { type: "doc", content: [] } },
          ctx,
        }).pipe(Effect.exit);
        const message = yield* db.memberChatMessage.findUniqueOrThrow({ where: { id } });

        expect(editResult).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(message.editedAt).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] message.delete", () => {
  it.effect(
    "should delete own message",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const { id, args } = createMessage();

        yield* runMutator(messageClientMutators.create, { args, ctx });

        const deleteResult = yield* runMutator(messageClientMutators.delete, {
          args: { id },
          ctx,
        }).pipe(Effect.exit);

        expect(deleteResult).toStrictEqual(Exit.succeed(undefined));

        const deleted = yield* db.memberChatMessage
          .findFirst({ where: { id } })
          .pipe(Effect.map(Option.fromNullable));

        expect(Option.isNone(deleted)).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail when deleting another member's message",
    Effect.fn(
      function* () {
        const { id, args } = createMessage();

        yield* runMutator(messageClientMutators.create, { args, ctx });

        const deleteResult = yield* runMutator(messageClientMutators.delete, {
          args: { id },
          ctx: { ...ctx, memberId: FABIA_MEMBER_ID },
        }).pipe(Effect.exit);

        expect(deleteResult).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: "You can only modify your own messages" })),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail when deleting a non-existent message",
    Effect.fn(
      function* () {
        const deleteResult = yield* runMutator(messageClientMutators.delete, {
          args: { id: createId() },
          ctx,
        }).pipe(Effect.exit);

        expect(deleteResult).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should decrement unread count when deleting an unread message",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const { id, args } = createMessage();

        yield* runMutator(messageClientMutators.create, { args, ctx });

        // Verify unread count was incremented by create
        const convBefore = yield* db.memberChatConversation
          .findFirst({
            where: { fromMemberId: BRUNO_MEMBER_ID, toMemberId: FABIA_MEMBER_ID },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(convBefore.unreadCount).toBe(1);

        yield* runMutator(messageClientMutators.delete, {
          args: { id },
          ctx,
        });

        const convAfter = yield* db.memberChatConversation
          .findFirst({
            where: { fromMemberId: BRUNO_MEMBER_ID, toMemberId: FABIA_MEMBER_ID },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(convAfter.unreadCount).toBe(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should reject a repeated delete without decrementing counters again",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const { id, args } = createMessage();

        yield* runMutator(messageClientMutators.create, { args, ctx });
        yield* runMutator(messageClientMutators.delete, { args: { id }, ctx });

        const afterFirst = yield* db.memberChatConversation.findMany({
          where: {
            OR: [
              { fromMemberId: BRUNO_MEMBER_ID, toMemberId: FABIA_MEMBER_ID },
              { fromMemberId: FABIA_MEMBER_ID, toMemberId: BRUNO_MEMBER_ID },
            ],
          },
          orderBy: { fromMemberId: "asc" },
        });
        const repeated = yield* runMutator(messageClientMutators.delete, {
          args: { id },
          ctx,
        }).pipe(Effect.exit);
        const afterRepeated = yield* db.memberChatConversation.findMany({
          where: {
            OR: [
              { fromMemberId: BRUNO_MEMBER_ID, toMemberId: FABIA_MEMBER_ID },
              { fromMemberId: FABIA_MEMBER_ID, toMemberId: BRUNO_MEMBER_ID },
            ],
          },
          orderBy: { fromMemberId: "asc" },
        });

        expect(repeated).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(afterRepeated).toStrictEqual(afterFirst);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail when a deactivated sender deletes through a stale session",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const { id, args } = createMessage();

        yield* runMutator(messageClientMutators.create, { args, ctx });
        yield* db.member.update({
          where: { id: BRUNO_MEMBER_ID },
          data: { deactivated: true },
        });

        const deleteResult = yield* runMutator(messageClientMutators.delete, {
          args: { id },
          ctx,
        }).pipe(Effect.exit);
        const message = yield* db.memberChatMessage.findUnique({ where: { id } });

        expect(deleteResult).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(message).not.toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
