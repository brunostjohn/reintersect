import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { observeRedisPublications } from "@reintersect/effect/test/redis";
import { Effect, Exit } from "effect";
import { createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { STORY_ACCESS_CHANNEL } from "#collab/auth/publish";
import { aiConversationServerMutators } from "#mutations/server/ai/conversation";
import { evidenceKeys, purgedEvidence } from "#mutations/server/stories/testFixtures";

const brunoContext = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const seedConversation = Effect.fn("test.seedConversation")(function* (
  generationRequestedAt: Date | null = null,
) {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.memberAgentConversation.create({
    data: {
      id,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      title: "New Chat",
      state: { create: { generationRequestedAt } },
    },
  });

  return id;
});

describe("[zero.server] ai conversation mutators", () => {
  it.effect(
    "deletes the conversation and defers the coding sandbox teardown",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const backgroundJobs = yield* BackgroundJobsTest;

        const conversationId = yield* seedConversation();

        const result = yield* runMutator(aiConversationServerMutators.deleteConversation, {
          args: { id: conversationId },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        const conversation = yield* db.memberAgentConversation.findUniqueOrThrow({
          where: { id: conversationId },
        });
        expect(conversation.deletedAt).not.toBeNull();
        expect(yield* backgroundJobs.getScheduledJobs).toContainEqual(
          expect.objectContaining({
            jobId: "teardown-coding-sandbox",
            payload: { conversationId },
            idempotencyKey: `teardown-${conversationId}`,
          }),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.live(
    "cancels a queued generation while deleting the conversation",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const backgroundJobs = yield* BackgroundJobsTest;

        const conversationId = yield* seedConversation(new Date());

        yield* runMutator(aiConversationServerMutators.deleteConversation, {
          args: { id: conversationId },
          ctx: brunoContext,
        });

        const state = yield* db.memberAgentConversationState.findUniqueOrThrow({
          where: { id: conversationId },
        });

        expect(state.generationRequestedAt).toBeNull();
        expect(state.queuePausedAt).not.toBeNull();
        expect(yield* backgroundJobs.getScheduledJobs).toContainEqual(
          expect.objectContaining({
            jobId: "teardown-coding-sandbox",
            payload: { conversationId },
            idempotencyKey: `teardown-${conversationId}`,
          }),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 60_000 },
  );

  it.effect(
    "publishes a story access change for the deleted conversation once the delete commits",
    Effect.fn(
      function* () {
        const conversationId = yield* seedConversation();

        const { publications } = yield* observeRedisPublications({
          operation: runMutator(aiConversationServerMutators.deleteConversation, {
            args: { id: conversationId },
            ctx: brunoContext,
          }),
        });

        expect(
          publications
            .filter(({ channel }) => channel === STORY_ACCESS_CHANNEL)
            .map(({ message }) => JSON.parse(message)),
        ).toStrictEqual([{ _tag: "agentChat", agentConversationId: conversationId }]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

const seedAnswer = Effect.fn("test.seedAnswer")(function* (conversationId: string) {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.memberAgentConversationAssistantMessage.create({
    data: { id, conversationId, message: { id, role: "assistant", parts: [] } },
  });

  return id;
});

describe("[zero.server] ai.deleteConversation story evidence purge", () => {
  it.effect(
    "queues the chat and each of its answers, and nothing from other chats",
    Effect.fn(
      function* () {
        const conversationId = yield* seedConversation();
        const otherConversationId = yield* seedConversation();
        const firstAnswerId = yield* seedAnswer(conversationId);
        const secondAnswerId = yield* seedAnswer(conversationId);

        yield* seedAnswer(otherConversationId);

        const result = yield* runMutator(aiConversationServerMutators.deleteConversation, {
          args: { id: conversationId },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(yield* purgedEvidence).toStrictEqual(
          evidenceKeys([
            ["agentChat", conversationId],
            ["agentMessage", firstAnswerId],
            ["agentMessage", secondAnswerId],
          ]),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "queues nothing when someone else's chat can't be deleted",
    Effect.fn(
      function* () {
        const conversationId = yield* seedConversation();

        yield* seedAnswer(conversationId);

        const result = yield* runMutator(aiConversationServerMutators.deleteConversation, {
          args: { id: conversationId },
          ctx: { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID },
        }).pipe(Effect.exit);

        expect(Exit.isFailure(result)).toBe(true);
        expect(yield* purgedEvidence).toStrictEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
