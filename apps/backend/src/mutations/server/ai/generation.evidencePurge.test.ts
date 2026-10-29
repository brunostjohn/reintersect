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
import { createUlid } from "@reintersect/database/ulid";
import { Effect, Exit } from "effect";
import {
  createServerTestLayer,
  MockConfigProvider,
  runMutator,
  validParagraphContent,
} from "#__test__/index";
import { aiServerMutators } from "#mutations/server/ai/index";
import { evidenceKeys, purgedEvidence } from "#mutations/server/stories/testFixtures";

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

const seedConversation = Effect.gen(function* () {
  const db = yield* PrismaService;

  const id = createId();

  yield* db.memberAgentConversation.create({
    data: {
      id,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      title: "New Chat",
      state: { create: {} },
    },
  });

  return id;
});

interface SeedTurnOptions {
  readonly conversationId: string;
  readonly at: number;
}

const seedQuestion = Effect.fn("test.seedQuestion")(function* ({
  conversationId,
  at,
}: SeedTurnOptions) {
  const db = yield* PrismaService;

  const userMessageId = createId();
  const eventId = createUlid(at);

  yield* db.memberAgentConversationUserMessage.create({
    data: {
      id: userMessageId,
      conversationId,
      authorId: BRUNO_MEMBER_ID,
      content: validParagraphContent,
    },
  });
  yield* db.memberAgentConversationEvent.create({
    data: { id: eventId, conversationId, sortPath: eventId, userMessageId },
  });

  return { userMessageId, eventId };
});

const seedAnswer = Effect.fn("test.seedAnswer")(function* ({
  conversationId,
  at,
}: SeedTurnOptions) {
  const db = yield* PrismaService;

  const assistantMessageId = createId();
  const eventId = createUlid(at);

  yield* db.memberAgentConversationAssistantMessage.create({
    data: {
      id: assistantMessageId,
      conversationId,
      completedAt: new Date(at),
      message: { id: assistantMessageId, role: "assistant", parts: [] },
    },
  });
  yield* db.memberAgentConversationEvent.create({
    data: { id: eventId, conversationId, sortPath: eventId, assistantMessageId },
  });

  return { assistantMessageId, eventId };
});

describe("[zero.server] ai.regenerateAssistantMessage story evidence purge", () => {
  it.effect(
    "queues the regenerated answer by message id and by its event id",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const conversationId = yield* seedConversation;
        const at = Date.now();

        yield* seedQuestion({ conversationId, at });

        const answer = yield* seedAnswer({ conversationId, at: at + 1 });

        const result = yield* runMutator(aiServerMutators.regenerateAssistantMessage, {
          args: { conversationId, assistantMessageId: answer.assistantMessageId },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(
          yield* db.memberAgentConversationEvent.findUnique({ where: { id: answer.eventId } }),
        ).toBeNull();
        expect(yield* purgedEvidence).toStrictEqual(
          evidenceKeys([
            ["agentMessage", answer.assistantMessageId],
            ["agentMessage", answer.eventId],
          ]),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "queues nothing when the regenerate is refused",
    Effect.fn(
      function* () {
        const conversationId = yield* seedConversation;
        const at = Date.now();

        yield* seedQuestion({ conversationId, at });

        const answer = yield* seedAnswer({ conversationId, at: at + 1 });

        const result = yield* runMutator(aiServerMutators.regenerateAssistantMessage, {
          args: { conversationId, assistantMessageId: answer.assistantMessageId },
          ctx: fabiaContext,
        }).pipe(Effect.exit);

        expect(Exit.isFailure(result)).toBe(true);
        expect(yield* purgedEvidence).toStrictEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] ai.editUserMessage story evidence purge", () => {
  it.effect(
    "queues every turn after the edited message, never the edited message itself",
    Effect.fn(
      function* () {
        const conversationId = yield* seedConversation;
        const at = Date.now();

        const question = yield* seedQuestion({ conversationId, at });
        const answer = yield* seedAnswer({ conversationId, at: at + 1 });
        const followUp = yield* seedQuestion({ conversationId, at: at + 2 });
        const followUpAnswer = yield* seedAnswer({ conversationId, at: at + 3 });

        const result = yield* runMutator(aiServerMutators.editUserMessage, {
          args: {
            conversationId,
            userMessageId: question.userMessageId,
            content: validParagraphContent,
          },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(yield* purgedEvidence).toStrictEqual(
          evidenceKeys([
            ["agentMessage", answer.eventId],
            ["agentMessage", answer.assistantMessageId],
            ["agentMessage", followUp.eventId],
            ["agentMessage", followUpAnswer.eventId],
            ["agentMessage", followUpAnswer.assistantMessageId],
          ]),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "queues nothing when the edited message is the last turn",
    Effect.fn(
      function* () {
        const conversationId = yield* seedConversation;

        const question = yield* seedQuestion({ conversationId, at: Date.now() });

        const result = yield* runMutator(aiServerMutators.editUserMessage, {
          args: {
            conversationId,
            userMessageId: question.userMessageId,
            content: validParagraphContent,
          },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(yield* purgedEvidence).toStrictEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
