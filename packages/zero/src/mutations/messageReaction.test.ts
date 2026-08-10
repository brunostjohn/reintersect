import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect, Exit, Option } from "effect";
import { NoSuchElementException } from "effect/Cause";
import { createAllDbsLayer, runMutator } from "#__test__/index";
import { AlreadyExistsException } from "#effect/errors";
import { messageReactionClientMutators } from "#mutations/index";

describe("[zero.client] messageReaction.create", () => {
  it.effect(
    "should create a reaction on a message the user received",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const reactionId = createId();

        // Create a message from Bruno to Fabia
        const message = yield* db.memberChatMessage.create({
          data: {
            fromMemberId: BRUNO_MEMBER_ID,
            toMemberId: FABIA_MEMBER_ID,
            content: { type: "doc", content: [] },
          },
        });

        // Fabia (recipient) reacts to the message
        const mutatorResult = yield* runMutator(messageReactionClientMutators.create, {
          args: {
            createdAt: Date.now(),
            id: reactionId,
            messageId: message.id,
            emoji: "👍",
          },
          ctx: {
            memberId: FABIA_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: FABIA_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const createdReaction = yield* db.memberChatMessageReaction
          .findFirst({
            where: { id: reactionId },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(createdReaction.messageId).toBe(message.id);
        expect(createdReaction.emoji).toBe("👍");
        expect(createdReaction.memberId).toBe(FABIA_MEMBER_ID);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should create a reaction on a message the user sent",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const reactionId = createId();

        // Create a message from Bruno to Fabia
        const message = yield* db.memberChatMessage.create({
          data: {
            fromMemberId: BRUNO_MEMBER_ID,
            toMemberId: FABIA_MEMBER_ID,
            content: { type: "doc", content: [] },
          },
        });

        // Bruno (sender) reacts to his own message
        const mutatorResult = yield* runMutator(messageReactionClientMutators.create, {
          args: {
            createdAt: Date.now(),
            id: reactionId,
            messageId: message.id,
            emoji: "❤️",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const createdReaction = yield* db.memberChatMessageReaction
          .findFirst({
            where: { id: reactionId },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(createdReaction.memberId).toBe(BRUNO_MEMBER_ID);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail to create duplicate reaction",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        // Create a message
        const message = yield* db.memberChatMessage.create({
          data: {
            fromMemberId: BRUNO_MEMBER_ID,
            toMemberId: FABIA_MEMBER_ID,
            content: { type: "doc", content: [] },
          },
        });

        // Create existing reaction
        yield* db.memberChatMessageReaction.create({
          data: {
            memberId: BRUNO_MEMBER_ID,
            messageId: message.id,
            emoji: "🎉",
          },
        });

        const mutatorResult = yield* runMutator(messageReactionClientMutators.create, {
          args: {
            createdAt: Date.now(),
            id: createId(),
            messageId: message.id,
            emoji: "🎉",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(
          Exit.fail(
            new AlreadyExistsException({
              message: "Reaction already exists",
              entityName: "messageReaction",
            }),
          ),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail to react to a message the user is not part of",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        // Create a message between seeded sender and recipient.
        const message = yield* db.memberChatMessage.create({
          data: {
            fromMemberId: BRUNO_MEMBER_ID,
            toMemberId: FABIA_MEMBER_ID,
            content: { type: "doc", content: [] },
          },
        });

        // Austin tries to react (not sender or recipient)
        const mutatorResult = yield* runMutator(messageReactionClientMutators.create, {
          args: {
            createdAt: Date.now(),
            id: createId(),
            messageId: message.id,
            emoji: "👍",
          },
          ctx: {
            memberId: AUSTIN_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: AUSTIN_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] messageReaction.delete", () => {
  it.effect(
    "should delete own reaction",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        // Create a message
        const message = yield* db.memberChatMessage.create({
          data: {
            fromMemberId: BRUNO_MEMBER_ID,
            toMemberId: FABIA_MEMBER_ID,
            content: { type: "doc", content: [] },
          },
        });

        // Create a reaction to delete
        const reaction = yield* db.memberChatMessageReaction.create({
          data: {
            memberId: BRUNO_MEMBER_ID,
            messageId: message.id,
            emoji: "🔥",
          },
        });

        const mutatorResult = yield* runMutator(messageReactionClientMutators.delete, {
          args: {
            messageId: message.id,
            emoji: "🔥",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const deletedReaction = yield* db.memberChatMessageReaction
          .findFirst({
            where: { id: reaction.id },
          })
          .pipe(Effect.map(Option.fromNullable));

        expect(deletedReaction.pipe(Option.isNone)).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail to delete reaction if not found",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        // Create a message
        const message = yield* db.memberChatMessage.create({
          data: {
            fromMemberId: BRUNO_MEMBER_ID,
            toMemberId: FABIA_MEMBER_ID,
            content: { type: "doc", content: [] },
          },
        });

        // Try to delete a reaction that doesn't exist
        const mutatorResult = yield* runMutator(messageReactionClientMutators.delete, {
          args: {
            messageId: message.id,
            emoji: "👻", // This reaction doesn't exist
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail to delete another user's reaction on a shared message",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        // Create a message between seeded sender and recipient.
        const message = yield* db.memberChatMessage.create({
          data: {
            fromMemberId: BRUNO_MEMBER_ID,
            toMemberId: FABIA_MEMBER_ID,
            content: { type: "doc", content: [] },
          },
        });

        // Fabia creates a reaction
        yield* db.memberChatMessageReaction.create({
          data: {
            memberId: FABIA_MEMBER_ID,
            messageId: message.id,
            emoji: "❤️",
          },
        });

        // Bruno (sender, part of the conversation) tries to delete Fabia's reaction
        const mutatorResult = yield* runMutator(messageReactionClientMutators.delete, {
          args: {
            messageId: message.id,
            emoji: "❤️",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        // Should fail because the reaction query filters by current user's memberId
        expect(mutatorResult).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
