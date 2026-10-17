import { nextTick } from "node:process";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Deferred, Effect, Fiber, Layer } from "effect";
import { cancelConversationGeneration } from "#services/generationCancellation";

const TEST_LAYER = Layer.mergeAll(createAllDbsLayer({ seed: true }), RedisTestLayer);
const TEST_TIMEOUT = { timeout: 60_000 };
const doc = { type: "doc", content: [] } as PrismaJson.TiptapDocument;

interface SeedConversationOptions {
  readonly generationRequestedAt?: Date;
  readonly ongoingStreamId?: string;
}

const seedConversation = Effect.fn("test.seedConversation")(function* (
  options: SeedConversationOptions = {},
) {
  const db = yield* PrismaService;

  const id = createId();

  yield* db.memberAgentConversation.create({
    data: {
      id,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      title: "Cancellation",
      generationRequestedAt: options.generationRequestedAt ?? null,
      ongoingStreamId: options.ongoingStreamId ?? null,
    },
  });

  return id;
});

const seedClaimedMessage = Effect.fn("test.seedClaimedMessage")(function* (
  conversationId: string,
  claimId: string,
) {
  const db = yield* PrismaService;

  const id = createId();

  yield* db.memberAgentConversationQueuedMessage.create({
    data: {
      id,
      conversationId,
      authorId: BRUNO_MEMBER_ID,
      kind: "Queued",
      status: "Claimed",
      content: doc,
      position: "a1",
      claimId,
      claimedAt: new Date(),
    },
  });

  return id;
});

describe("cancelConversationGeneration", () => {
  it.live(
    "reports an idle conversation without pausing its queue",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const conversationId = yield* seedConversation();

      const outcome = yield* cancelConversationGeneration(conversationId);

      expect(outcome).toBe("idle");

      const conversation = yield* db.memberAgentConversation.findUniqueOrThrow({
        where: { id: conversationId },
      });

      expect(conversation.queuePausedAt).toBeNull();
    }, Effect.provide(TEST_LAYER)),
    TEST_TIMEOUT,
  );

  it.live(
    "interrupts a live stream and leaves its lifecycle columns to the worker",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const ongoingStreamId = createId();
      const conversationId = yield* seedConversation({
        generationRequestedAt: new Date(),
        ongoingStreamId,
      });

      const outcome = yield* cancelConversationGeneration(conversationId);

      expect(outcome).toBe("interrupted");

      const conversation = yield* db.memberAgentConversation.findUniqueOrThrow({
        where: { id: conversationId },
      });

      expect(conversation.ongoingStreamId).toBe(ongoingStreamId);
      expect(conversation.queuePausedAt).toBeNull();
    }, Effect.provide(TEST_LAYER)),
    TEST_TIMEOUT,
  );

  it.live(
    "cancels a queued run and returns its claimed messages to the queue",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const conversationId = yield* seedConversation({ generationRequestedAt: new Date() });
      const queuedMessageId = yield* seedClaimedMessage(conversationId, createId());

      const outcome = yield* cancelConversationGeneration(conversationId);

      expect(outcome).toBe("queued-cancelled");

      const conversation = yield* db.memberAgentConversation.findUniqueOrThrow({
        where: { id: conversationId },
      });
      const queuedMessage = yield* db.memberAgentConversationQueuedMessage.findUniqueOrThrow({
        where: { id: queuedMessageId },
      });

      expect(conversation.generationRequestedAt).toBeNull();
      expect(conversation.queuePausedAt).not.toBeNull();
      expect(queuedMessage.status).toBe("Pending");
      expect(queuedMessage.claimId).toBeNull();
      expect(queuedMessage.claimedAt).toBeNull();
    }, Effect.provide(TEST_LAYER)),
    TEST_TIMEOUT,
  );

  it.live(
    "leaves a newer generation request intact when the compare and set loses",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const generationRequestedAt = new Date(1_700_000_000_000);
      const conversationId = yield* seedConversation({ generationRequestedAt });
      const newerRequestedAt = new Date(1_700_000_060_000);

      const reading = yield* Deferred.make<void>();

      const cancelling = yield* Effect.fork(
        Deferred.succeed(reading, undefined).pipe(
          Effect.andThen(cancelConversationGeneration(conversationId)),
        ),
      );

      yield* Deferred.await(reading);
      yield* Effect.promise(() => new Promise<void>((resolve) => nextTick(resolve)));

      yield* db.memberAgentConversation.update({
        where: { id: conversationId },
        data: { generationRequestedAt: newerRequestedAt },
      });

      const outcome = yield* Fiber.join(cancelling);

      expect(outcome).toBe("idle");

      const conversation = yield* db.memberAgentConversation.findUniqueOrThrow({
        where: { id: conversationId },
      });

      expect(conversation.generationRequestedAt).toStrictEqual(newerRequestedAt);
      expect(conversation.queuePausedAt).toBeNull();
    }, Effect.provide(TEST_LAYER)),
    TEST_TIMEOUT,
  );

  it.live(
    "releases the conversation mutex after cancelling a queued run",
    Effect.fn(function* () {
      const redis = yield* RedisClientService;

      const conversationId = yield* seedConversation({ generationRequestedAt: new Date() });
      const mutex = redis.synchronizedMutex(conversationId);

      yield* mutex.unsafeLock;

      const outcome = yield* cancelConversationGeneration(conversationId);

      expect(outcome).toBe("queued-cancelled");
      expect(yield* redis.synchronizedMutex(conversationId).isLocked).toBe(false);
    }, Effect.provide(TEST_LAYER)),
    TEST_TIMEOUT,
  );
});
