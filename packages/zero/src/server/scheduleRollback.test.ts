import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, PrismaService } from "@reintersect/database";
import { updateConversationState } from "@reintersect/database/turnState";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Effect, Ref } from "effect";
import { at, createAllDbsLayer, seedConversation } from "#__test__/index";
import { withScheduleRollback } from "./scheduleRollback";

interface UnlockCall {
  readonly conversationId: string;
  readonly unlockId?: string;
}

interface SeedPendingGenerationOptions {
  readonly ongoingStreamId?: string;
}

const UNLOCK_ID = "unlock-1";

const seedPendingGeneration = Effect.fn("test.seedPendingGeneration")(function* ({
  ongoingStreamId,
}: SeedPendingGenerationOptions) {
  const conversationId = yield* seedConversation({
    memberId: BRUNO_MEMBER_ID,
    lastMessageAt: at(0),
  });
  yield* updateConversationState({
    conversationId,
    data: { generationRequestedAt: at(1), ongoingStreamId: ongoingStreamId ?? null },
  });

  return conversationId;
});

const readConversation = (conversationId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.memberAgentConversationState.findUniqueOrThrow({
      where: { id: conversationId },
      select: { generationRequestedAt: true, hasError: true },
    });
  });

const withFakeRedis = <A, E, R>(
  effect: Effect.Effect<A, E, R>,
  unlocks: Ref.Ref<ReadonlyArray<UnlockCall>>,
) =>
  Effect.provideService(effect, RedisClientService, {
    synchronizedMutex: (conversationId: string, options?: { readonly unlockId?: string }) => ({
      unlock: Ref.update(unlocks, (existing) => [
        ...existing,
        { conversationId, unlockId: options?.unlockId },
      ]),
    }),
  } as never);

describe("[zero.server] withScheduleRollback", () => {
  it.effect(
    "passes a successful schedule through without touching the conversation or the lock",
    () =>
      Effect.gen(function* () {
        const unlocks = yield* Ref.make<ReadonlyArray<UnlockCall>>([]);
        const conversationId = yield* seedPendingGeneration({});

        const result = yield* withScheduleRollback(Effect.succeed("scheduled"), {
          conversationId,
          unlockId: UNLOCK_ID,
        }).pipe((effect) => withFakeRedis(effect, unlocks));

        expect(result).toBe("scheduled");
        expect(yield* readConversation(conversationId)).toStrictEqual({
          generationRequestedAt: at(1),
          hasError: false,
        });
        expect(yield* Ref.get(unlocks)).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "marks the conversation failed and releases the lock when scheduling fails",
    () =>
      Effect.gen(function* () {
        const unlocks = yield* Ref.make<ReadonlyArray<UnlockCall>>([]);
        const conversationId = yield* seedPendingGeneration({});

        yield* withScheduleRollback(Effect.fail("queue unavailable"), {
          conversationId,
          unlockId: UNLOCK_ID,
        }).pipe((effect) => withFakeRedis(effect, unlocks));

        expect(yield* readConversation(conversationId)).toStrictEqual({
          generationRequestedAt: null,
          hasError: true,
        });
        expect(yield* Ref.get(unlocks)).toStrictEqual([{ conversationId, unlockId: UNLOCK_ID }]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "marks a conversation that predates its state row failed on its new state row",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const unlocks = yield* Ref.make<ReadonlyArray<UnlockCall>>([]);
        const conversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
        });

        yield* db.memberAgentConversationState.deleteMany({ where: { id: conversationId } });
        yield* db.memberAgentConversation.update({
          where: { id: conversationId },
          data: {
            legacyGenerationRequestedAt: at(1),
            legacyGenerationRequestedById: BRUNO_MEMBER_ID,
          },
        });

        yield* withScheduleRollback(Effect.fail("queue unavailable"), {
          conversationId,
          unlockId: UNLOCK_ID,
        }).pipe((effect) => withFakeRedis(effect, unlocks));

        expect(yield* readConversation(conversationId)).toStrictEqual({
          generationRequestedAt: null,
          hasError: true,
        });
        expect(
          yield* db.memberAgentConversation.findUniqueOrThrow({
            where: { id: conversationId },
            select: { legacyGenerationRequestedAt: true, legacyHasError: true },
          }),
        ).toStrictEqual({ legacyGenerationRequestedAt: null, legacyHasError: false });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "leaves a conversation with a live stream alone but still releases the lock",
    () =>
      Effect.gen(function* () {
        const unlocks = yield* Ref.make<ReadonlyArray<UnlockCall>>([]);
        const conversationId = yield* seedPendingGeneration({ ongoingStreamId: "stream-1" });

        yield* withScheduleRollback(Effect.fail("queue unavailable"), {
          conversationId,
          unlockId: UNLOCK_ID,
        }).pipe((effect) => withFakeRedis(effect, unlocks));

        expect(yield* readConversation(conversationId)).toStrictEqual({
          generationRequestedAt: at(1),
          hasError: false,
        });
        expect(yield* Ref.get(unlocks)).toStrictEqual([{ conversationId, unlockId: UNLOCK_ID }]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
