import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect, Exit } from "effect";
import { createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { aiConversationServerMutators } from "#mutations/server/ai/conversation";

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
});
