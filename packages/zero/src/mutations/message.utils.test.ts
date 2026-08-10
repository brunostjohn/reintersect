import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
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
      createdAt: Date.now(),
      conversationId: createId(),
      reverseConversationId: createId(),
    },
  };
};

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
});
