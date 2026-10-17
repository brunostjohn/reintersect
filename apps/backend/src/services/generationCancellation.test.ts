import type { Prisma } from "@reintersect/database/generatedClient";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer, Ref } from "effect";
import { cancelConversationGeneration } from "#services/generationCancellation";

const TEST_LAYER = Layer.mergeAll(createAllDbsLayer({ seed: true }), RedisTestLayer);
const TEST_TIMEOUT = { timeout: 60_000 };
const doc = { type: "doc", content: [] } as PrismaJson.TiptapDocument;

interface SeedConversationOptions {
  readonly generationRequestedAt?: Date;
  readonly ongoingStreamId?: string;
  readonly lastMessageAt?: Date;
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
      lastMessageAt: options.lastMessageAt,
      state: {
        create: {
          generationRequestedAt: options.generationRequestedAt ?? null,
          ongoingStreamId: options.ongoingStreamId ?? null,
        },
      },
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

      const state = yield* db.memberAgentConversationState.findUniqueOrThrow({
        where: { id: conversationId },
      });

      expect(state.queuePausedAt).toBeNull();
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

      const state = yield* db.memberAgentConversationState.findUniqueOrThrow({
        where: { id: conversationId },
      });

      expect(state.ongoingStreamId).toBe(ongoingStreamId);
      expect(state.queuePausedAt).toBeNull();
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

      const state = yield* db.memberAgentConversationState.findUniqueOrThrow({
        where: { id: conversationId },
      });
      const queuedMessage = yield* db.memberAgentConversationQueuedMessage.findUniqueOrThrow({
        where: { id: queuedMessageId },
      });

      expect(state.generationRequestedAt).toBeNull();
      expect(state.queuePausedAt).not.toBeNull();
      expect(queuedMessage.status).toBe("Pending");
      expect(queuedMessage.claimId).toBeNull();
      expect(queuedMessage.claimedAt).toBeNull();
    }, Effect.provide(TEST_LAYER)),
    TEST_TIMEOUT,
  );

  it.live(
    "ends a cancelled queued turn by moving the conversation's last message time once",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const sentAt = new Date(1_700_000_000_000);
      const conversationId = yield* seedConversation({
        generationRequestedAt: new Date(),
        lastMessageAt: sentAt,
      });

      const outcome = yield* cancelConversationGeneration(conversationId);
      const conversation = yield* db.memberAgentConversation.findUniqueOrThrow({
        where: { id: conversationId },
        include: { state: true },
      });

      expect(outcome).toBe("queued-cancelled");
      expect(conversation.lastMessageAt.getTime()).toBeGreaterThan(sentAt.getTime());
      expect(conversation.lastMessageAt).toStrictEqual(conversation.state?.queuePausedAt);

      const repeated = yield* cancelConversationGeneration(conversationId);
      const after = yield* db.memberAgentConversation.findUniqueOrThrow({
        where: { id: conversationId },
      });

      expect(repeated).toBe("idle");
      expect(after.lastMessageAt).toStrictEqual(conversation.lastMessageAt);
      expect(after.updatedAt).toStrictEqual(conversation.updatedAt);
    }, Effect.provide(TEST_LAYER)),
    TEST_TIMEOUT,
  );

  it.live(
    "leaves a newer generation request intact when the compare and set loses",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const generationRequestedAt = new Date(1_700_000_000_000);
      const conversationId = yield* seedConversation({
        generationRequestedAt,
        lastMessageAt: generationRequestedAt,
      });
      const newerRequestedAt = new Date(1_700_000_060_000);

      const injected = yield* Ref.make(false);
      const requestNewerOnce = Ref.getAndSet(injected, true).pipe(
        Effect.flatMap((already) =>
          db.memberAgentConversationState
            .update({
              where: { id: conversationId },
              data: { generationRequestedAt: newerRequestedAt },
            })
            .pipe(Effect.unless(() => already)),
        ),
        Effect.orDie,
      );
      const newerRequestAfterLifecycleRead = {
        ...db,
        memberAgentConversation: {
          ...db.memberAgentConversation,
          findUnique: <T extends Prisma.MemberAgentConversationFindUniqueArgs>(
            args: Prisma.SelectSubset<T, Prisma.MemberAgentConversationFindUniqueArgs>,
          ) => db.memberAgentConversation.findUnique(args).pipe(Effect.tap(() => requestNewerOnce)),
        },
      };

      const outcome = yield* cancelConversationGeneration(conversationId).pipe(
        Effect.provideService(PrismaService, newerRequestAfterLifecycleRead),
      );

      expect(yield* Ref.get(injected)).toBe(true);
      expect(outcome).toBe("idle");

      const state = yield* db.memberAgentConversationState.findUniqueOrThrow({
        where: { id: conversationId },
      });

      expect(state.generationRequestedAt).toStrictEqual(newerRequestedAt);
      expect(state.queuePausedAt).toBeNull();
      expect(
        (yield* db.memberAgentConversation.findUniqueOrThrow({ where: { id: conversationId } }))
          .lastMessageAt,
      ).toStrictEqual(generationRequestedAt);
    }, Effect.provide(TEST_LAYER)),
    TEST_TIMEOUT,
  );

  it.live(
    "moves a queued request on a conversation without a state row into state before cancelling it",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const conversationId = createId();

      yield* db.memberAgentConversation.create({
        data: {
          id: conversationId,
          memberId: BRUNO_MEMBER_ID,
          organizationId: REINTERSECT_ORG_ID,
          title: "Cancellation",
          legacyGenerationRequestedAt: new Date(),
          legacyGenerationRequestedById: BRUNO_MEMBER_ID,
          legacyEventCount: 2,
        },
      });

      const outcome = yield* cancelConversationGeneration(conversationId);

      expect(outcome).toBe("queued-cancelled");

      const conversation = yield* db.memberAgentConversation.findUniqueOrThrow({
        where: { id: conversationId },
        include: { state: true },
      });

      expect(conversation.legacyGenerationRequestedAt).toBeNull();
      expect(conversation.state).toMatchObject({
        generationRequestedAt: null,
        generationRequestedById: BRUNO_MEMBER_ID,
        eventCount: 2,
      });
      expect(conversation.state?.queuePausedAt).not.toBeNull();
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
