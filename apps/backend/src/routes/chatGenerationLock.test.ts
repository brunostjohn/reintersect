import { describe, expect, it } from "@effect/vitest";
import { GenericError, MutexLockAlreadyHeldError } from "@reintersect/effect/errors";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Effect, Exit, Fiber, Layer, Ref, TestClock } from "effect";
import { lockChatGeneration } from "#routes/chatGenerationLock";

type MutexOperation = "lock" | "passLock" | "unlock";

interface FakeMutexOptions {
  readonly operations: Ref.Ref<ReadonlyArray<MutexOperation>>;
  readonly heldAttempts: number;
}

const fakeRedis = ({ operations, heldAttempts }: FakeMutexOptions) =>
  Effect.gen(function* () {
    const attempts = yield* Ref.make(0);
    const record = (operation: MutexOperation) =>
      Ref.update(operations, (all) => [...all, operation]);

    return Layer.succeed(RedisClientService, {
      synchronizedMutex: (conversationId: string) => ({
        unsafeLock: Ref.getAndUpdate(attempts, (count) => count + 1).pipe(
          Effect.tap(() => record("lock")),
          Effect.flatMap((count) =>
            count < heldAttempts
              ? Effect.fail(new MutexLockAlreadyHeldError({ id: conversationId, message: "held" }))
              : Effect.void,
          ),
        ),
        passLock: () => record("passLock"),
        unlock: record("unlock"),
      }),
    } as never);
  });

describe("POST /chat generation lock", () => {
  it.effect("waits for the previous run to release the lock instead of failing", () =>
    Effect.gen(function* () {
      const operations = yield* Ref.make<ReadonlyArray<MutexOperation>>([]);
      const redis = yield* fakeRedis({ operations, heldAttempts: 3 });

      const fiber = yield* lockChatGeneration("conversation-1").pipe(
        Effect.provide(redis),
        Effect.fork,
      );
      yield* TestClock.adjust("5 seconds");
      const unlockId = yield* Fiber.join(fiber);

      expect(unlockId).toBeTypeOf("string");
      expect(yield* Ref.get(operations)).toStrictEqual([
        "lock",
        "lock",
        "lock",
        "lock",
        "passLock",
      ]);
    }),
  );

  it.effect("answers with the route error once a conversation stays busy", () =>
    Effect.gen(function* () {
      const operations = yield* Ref.make<ReadonlyArray<MutexOperation>>([]);
      const redis = yield* fakeRedis({ operations, heldAttempts: Number.POSITIVE_INFINITY });

      const fiber = yield* lockChatGeneration("conversation-1").pipe(
        Effect.provide(redis),
        Effect.exit,
        Effect.fork,
      );
      yield* TestClock.adjust("1 minute");
      const exit = yield* Fiber.join(fiber);

      expect(exit).toStrictEqual(
        Exit.fail(
          new GenericError({ message: "A generation is already running for this conversation." }),
        ),
      );
      expect((yield* Ref.get(operations)).includes("passLock")).toBe(false);
    }),
  );

  it.effect("hands a free conversation's lock to the run", () =>
    Effect.gen(function* () {
      const operations = yield* Ref.make<ReadonlyArray<MutexOperation>>([]);
      const redis = yield* fakeRedis({ operations, heldAttempts: 0 });

      const unlockId = yield* lockChatGeneration("conversation-1").pipe(Effect.provide(redis));

      expect(unlockId).toBeTypeOf("string");
      expect(yield* Ref.get(operations)).toStrictEqual(["lock", "passLock"]);
    }),
  );
});
