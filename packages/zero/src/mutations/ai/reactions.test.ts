import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { Effect, Exit, Option } from "effect";
import { NoSuchElementException } from "effect/Cause";
import { createAllDbsLayer, runMutator } from "#__test__/index";
import { AlreadyExistsException } from "#effect/errors";
import { aiReactionClientMutators } from "#mutations/ai/reactions";

const brunoContext = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const fabiaContext = {
  memberId: FABIA_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: FABIA_USER_ID,
};

const austinContext = {
  memberId: AUSTIN_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: AUSTIN_USER_ID,
};

interface SeedConversationOptions {
  readonly grantedMemberId?: string;
  readonly grantedTeamId?: string;
}

const seedConversation = Effect.fn("test.seedReactionConversation")(function* ({
  grantedMemberId,
  grantedTeamId,
}: SeedConversationOptions) {
  const db = yield* PrismaService;

  const conversationId = createId();
  const userMessageId = createId();
  const assistantMessageId = createId();
  const now = Date.now();
  const userEventId = createUlid(now);
  const assistantEventId = createUlid(now + 1);

  yield* db.memberAgentConversation.create({
    data: {
      id: conversationId,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      title: "Reaction fixtures",
      state: { create: { eventCount: 2, messageCount: 2 } },
    },
  });

  yield* db.memberAgentConversationUserMessage.create({
    data: {
      id: userMessageId,
      conversationId,
      authorId: BRUNO_MEMBER_ID,
      content: { type: "doc", content: [] } as PrismaJson.TiptapDocument,
    },
  });
  yield* db.memberAgentConversationAssistantMessage.create({
    data: {
      id: assistantMessageId,
      conversationId,
      message: {
        id: assistantMessageId,
        role: "assistant",
        parts: [],
      } as PrismaJson.VercelAIUIMessage,
    },
  });
  yield* db.memberAgentConversationEvent.create({
    data: { id: userEventId, conversationId, sortPath: userEventId, userMessageId },
  });
  yield* db.memberAgentConversationEvent.create({
    data: { id: assistantEventId, conversationId, sortPath: assistantEventId, assistantMessageId },
  });

  if (grantedMemberId !== undefined) {
    yield* db.sharedMemberToMemberAgentConversation.create({
      data: {
        id: createId(),
        memberId: grantedMemberId,
        conversationId,
        permission: "readWrite",
        grantedById: BRUNO_MEMBER_ID,
      },
    });
  }

  if (grantedTeamId !== undefined) {
    yield* db.sharedCircleToMemberAgentConversation.create({
      data: {
        id: createId(),
        teamId: grantedTeamId,
        conversationId,
        permission: "readWrite",
        grantedById: BRUNO_MEMBER_ID,
      },
    });
  }

  return { conversationId, userMessageId, assistantMessageId };
});

describe("[zero.client] ai.addMessageReaction", () => {
  it.effect(
    "lets the owner react to a user message in a shared conversation",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { conversationId, userMessageId } = yield* seedConversation({
          grantedMemberId: FABIA_MEMBER_ID,
        });
        const reactionId = createId();

        const result = yield* runMutator(aiReactionClientMutators.addMessageReaction, {
          args: {
            conversationId,
            messageId: userMessageId,
            emoji: "👍",
            id: reactionId,
            createdAt: Date.now(),
          },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const reaction = yield* db.memberAgentConversationMessageReaction
          .findFirst({ where: { id: reactionId } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(reaction.userMessageId).toBe(userMessageId);
        expect(reaction.assistantMessageId).toBe(null);
        expect(reaction.memberId).toBe(BRUNO_MEMBER_ID);
        expect(reaction.emoji).toBe("👍");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "lets a member grantee react to an assistant message",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { conversationId, assistantMessageId } = yield* seedConversation({
          grantedMemberId: FABIA_MEMBER_ID,
        });
        const reactionId = createId();

        const result = yield* runMutator(aiReactionClientMutators.addMessageReaction, {
          args: {
            conversationId,
            messageId: assistantMessageId,
            emoji: "🎉",
            id: reactionId,
            createdAt: Date.now(),
          },
          ctx: fabiaContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const reaction = yield* db.memberAgentConversationMessageReaction
          .findFirst({ where: { id: reactionId } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(reaction.assistantMessageId).toBe(assistantMessageId);
        expect(reaction.userMessageId).toBe(null);
        expect(reaction.memberId).toBe(FABIA_MEMBER_ID);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "lets a circle grantee react",
    Effect.fn(
      function* () {
        const { conversationId, assistantMessageId } = yield* seedConversation({
          grantedTeamId: FRENS_TEAM_ID,
        });

        const result = yield* runMutator(aiReactionClientMutators.addMessageReaction, {
          args: {
            conversationId,
            messageId: assistantMessageId,
            emoji: "🔥",
            id: createId(),
            createdAt: Date.now(),
          },
          ctx: austinContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "rejects reacting in a conversation with no shares",
    Effect.fn(
      function* () {
        const { conversationId, userMessageId } = yield* seedConversation({});

        const result = yield* runMutator(aiReactionClientMutators.addMessageReaction, {
          args: {
            conversationId,
            messageId: userMessageId,
            emoji: "👍",
            id: createId(),
            createdAt: Date.now(),
          },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "rejects a duplicate reaction",
    Effect.fn(
      function* () {
        const { conversationId, userMessageId } = yield* seedConversation({
          grantedMemberId: FABIA_MEMBER_ID,
        });
        const args = {
          conversationId,
          messageId: userMessageId,
          emoji: "👍",
          id: createId(),
          createdAt: Date.now(),
        };

        yield* runMutator(aiReactionClientMutators.addMessageReaction, {
          args,
          ctx: brunoContext,
        });

        const result = yield* runMutator(aiReactionClientMutators.addMessageReaction, {
          args: { ...args, id: createId() },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new AlreadyExistsException({
              message: "Reaction already exists",
              entityName: "memberAgentConversationMessageReaction",
            }),
          ),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "rejects a member without a grant",
    Effect.fn(
      function* () {
        const { conversationId, userMessageId } = yield* seedConversation({
          grantedMemberId: AUSTIN_MEMBER_ID,
        });

        const result = yield* runMutator(aiReactionClientMutators.addMessageReaction, {
          args: {
            conversationId,
            messageId: userMessageId,
            emoji: "👍",
            id: createId(),
            createdAt: Date.now(),
          },
          ctx: fabiaContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] ai.removeMessageReaction", () => {
  it.effect(
    "removes the caller's own reaction even when the conversation has no shares",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { conversationId, assistantMessageId } = yield* seedConversation({});
        const reactionId = createId();

        yield* db.memberAgentConversationMessageReaction.create({
          data: {
            id: reactionId,
            memberId: BRUNO_MEMBER_ID,
            assistantMessageId,
            emoji: "🎉",
          },
        });

        const result = yield* runMutator(aiReactionClientMutators.removeMessageReaction, {
          args: { conversationId, messageId: assistantMessageId, emoji: "🎉" },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const remaining = yield* db.memberAgentConversationMessageReaction
          .findFirst({ where: { id: reactionId } })
          .pipe(Effect.map(Option.fromNullable));

        expect(remaining.pipe(Option.isNone)).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "cannot remove another member's reaction",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { conversationId, userMessageId } = yield* seedConversation({
          grantedMemberId: FABIA_MEMBER_ID,
        });
        const reactionId = createId();

        yield* db.memberAgentConversationMessageReaction.create({
          data: {
            id: reactionId,
            memberId: BRUNO_MEMBER_ID,
            userMessageId,
            emoji: "👍",
          },
        });

        const result = yield* runMutator(aiReactionClientMutators.removeMessageReaction, {
          args: { conversationId, messageId: userMessageId, emoji: "👍" },
          ctx: fabiaContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));

        const remaining = yield* db.memberAgentConversationMessageReaction
          .findFirst({ where: { id: reactionId } })
          .pipe(Effect.map(Option.fromNullable));

        expect(remaining.pipe(Option.isSome)).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "fails when the reaction does not exist",
    Effect.fn(
      function* () {
        const { conversationId, userMessageId } = yield* seedConversation({
          grantedMemberId: FABIA_MEMBER_ID,
        });

        const result = yield* runMutator(aiReactionClientMutators.removeMessageReaction, {
          args: { conversationId, messageId: userMessageId, emoji: "🫥" },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
