import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { GenerationInProgressException } from "@reintersect/zero/effect/errors";
import { Duration, Effect, Exit } from "effect";
import { createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { aiServerMutators } from "#mutations/server/ai/index";

const brunoContext = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const seedConversation = Effect.fn("test.seedConversation")(function* () {
  const db = yield* PrismaService;

  const id = createId();

  yield* db.memberAgentConversation.create({
    data: {
      id,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      title: "Compaction fixtures",
      modelProvider: "OpenAICodex",
      modelId: "gpt-5.5",
      state: { create: {} },
    },
  });

  return id;
});

const compactArgs = (conversationId: string) => ({
  conversationId,
  systemEventId: createId(),
  eventId: createUlid(Date.now()),
  participantId: createId(),
  modelProvider: "OpenAICodex" as const,
  modelId: "gpt-5.5",
});

describe("[zero.server] ai compaction", () => {
  it.effect(
    "writes the pending checkpoint, locks the conversation, and schedules the compaction job",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const redis = yield* RedisClientService;
        const bgJobs = yield* BackgroundJobsTest;

        const conversationId = yield* seedConversation();
        const args = compactArgs(conversationId);

        const result = yield* runMutator(aiServerMutators.compactConversation, {
          args,
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const conversation = yield* db.memberAgentConversation.findUniqueOrThrow({
          where: { id: conversationId },
          include: { systemEvents: true, events: true, state: true },
        });

        expect(conversation.state).toMatchObject({
          ongoingStreamId: null,
          generationRequestedAt: null,
          eventCount: 1,
        });
        expect(conversation.systemEvents).toHaveLength(1);
        expect(conversation.systemEvents[0]).toMatchObject({
          id: args.systemEventId,
          actorId: BRUNO_MEMBER_ID,
          kind: "compaction",
          data: { status: "pending" },
        });
        expect(conversation.events).toHaveLength(1);
        expect(conversation.events[0]).toMatchObject({
          id: args.eventId,
          sortPath: args.eventId,
          systemEventId: args.systemEventId,
        });

        const jobs = yield* bgJobs.getScheduledJobs;
        const compactionJobs = jobs.filter((job) => job.jobId === "compact-conversation");

        expect(compactionJobs).toHaveLength(1);
        expect(compactionJobs[0]?.idempotencyKey).toBe(args.systemEventId);
        expect(compactionJobs[0]?.payload).toMatchObject({
          chatId: conversationId,
          memberId: BRUNO_MEMBER_ID,
          systemEventId: args.systemEventId,
          conversationType: "reintersect",
          modelProvider: "OpenAICodex",
          modelId: "gpt-5.5",
        });

        const { unlockId } = (compactionJobs[0]?.payload ?? {}) as { unlockId: string };

        expect(unlockId).toBeTruthy();
        expect(yield* redis.synchronizedMutex(conversationId).isLocked).toBe(true);

        yield* redis.synchronizedMutex(conversationId, { unlockId }).unlock;
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rolls the checkpoint back when the conversation mutex is already held",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const redis = yield* RedisClientService;
        const bgJobs = yield* BackgroundJobsTest;

        const conversationId = yield* seedConversation();
        const args = compactArgs(conversationId);
        const mutex = redis.synchronizedMutex(conversationId);

        yield* mutex.unsafeLock;

        const result = yield* runMutator(aiServerMutators.compactConversation, {
          args,
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new GenerationInProgressException({
              message: "A generation is already running for this conversation.",
            }),
          ),
        );
        expect(
          yield* db.memberAgentConversationSystemEvent.count({ where: { conversationId } }),
        ).toBe(0);
        expect(yield* bgJobs.getScheduledJobs).toHaveLength(0);

        yield* mutex.unlock;
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "banks a compaction and arms the queue drain safety net",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const bgJobs = yield* BackgroundJobsTest;

        const conversationId = yield* seedConversation();
        const id = createId();

        const result = yield* runMutator(aiServerMutators.enqueueCompaction, {
          args: { conversationId, id, position: "a1", participantId: createId() },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const row = yield* db.memberAgentConversationQueuedMessage.findUniqueOrThrow({
          where: { id },
        });

        expect(row).toMatchObject({
          kind: "Compact",
          status: "Pending",
          authorId: BRUNO_MEMBER_ID,
        });
        expect(yield* bgJobs.getScheduledJobs).toContainEqual(
          expect.objectContaining({
            jobId: "drain-queued-messages",
            idempotencyKey: `enqueue-compact-${id}`,
            payload: { conversationId },
            options: expect.objectContaining({ delay: Duration.toMillis(Duration.seconds(5)) }),
          }),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
