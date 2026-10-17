import { describe, expect, it } from "@effect/vitest";
import { MutexLockAlreadyHeldError, MutexLockNotOwnedError } from "@reintersect/effect/errors";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Effect, Exit, Fiber, Layer, Ref, TestClock } from "effect";
import { GenerationInProgressException } from "#effect/errors";
import { acquireGenerationLock } from "./generationLock";

interface MutexCall {
  readonly conversationId: string;
  readonly operation: "lock" | "passLock" | "unlock";
  readonly unlockId?: string;
}

interface FakeMutexOptions {
  readonly calls: Ref.Ref<ReadonlyArray<MutexCall>>;
  readonly heldAttempts: number;
  readonly passLockFails?: boolean;
}

const alreadyHeld = (conversationId: string) =>
  new MutexLockAlreadyHeldError({ id: conversationId, message: "held" });

const fakeRedis = ({ calls, heldAttempts, passLockFails = false }: FakeMutexOptions) =>
  Effect.gen(function* () {
    const attempts = yield* Ref.make(0);
    const record = (call: MutexCall) => Ref.update(calls, (existing) => [...existing, call]);

    return Layer.succeed(RedisClientService, {
      synchronizedMutex: (conversationId: string) => ({
        unsafeLock: Ref.getAndUpdate(attempts, (count) => count + 1).pipe(
          Effect.tap(() => record({ conversationId, operation: "lock" })),
          Effect.flatMap((count) =>
            count < heldAttempts ? Effect.fail(alreadyHeld(conversationId)) : Effect.void,
          ),
        ),
        passLock: (unlockId: string) =>
          record({ conversationId, operation: "passLock", unlockId }).pipe(
            Effect.andThen(
              Effect.when(
                Effect.fail(new MutexLockNotOwnedError({ id: conversationId, message: "lost" })),
                () => passLockFails,
              ),
            ),
          ),
        unlock: record({ conversationId, operation: "unlock" }),
      }),
    } as never);
  });

describe("[zero.server] acquireGenerationLock", () => {
  it.effect("locks the conversation and hands the lock to a fresh unlock id", () =>
    Effect.gen(function* () {
      const calls = yield* Ref.make<ReadonlyArray<MutexCall>>([]);
      const redis = yield* fakeRedis({ calls, heldAttempts: 0 });

      const unlockId = yield* acquireGenerationLock("conversation-1").pipe(Effect.provide(redis));

      expect(yield* Ref.get(calls)).toStrictEqual([
        { conversationId: "conversation-1", operation: "lock" },
        { conversationId: "conversation-1", operation: "passLock", unlockId },
      ]);
    }),
  );

  it.effect("retries while another generation holds the lock", () =>
    Effect.gen(function* () {
      const calls = yield* Ref.make<ReadonlyArray<MutexCall>>([]);
      const redis = yield* fakeRedis({ calls, heldAttempts: 3 });

      const fiber = yield* acquireGenerationLock("conversation-1").pipe(
        Effect.provide(redis),
        Effect.fork,
      );
      yield* TestClock.adjust("5 seconds");
      const unlockId = yield* Fiber.join(fiber);

      const operations = (yield* Ref.get(calls)).map(({ operation }) => operation);
      expect(operations).toStrictEqual(["lock", "lock", "lock", "lock", "passLock"]);
      expect(unlockId).toBeTypeOf("string");
    }),
  );

  it.effect("fails with GenerationInProgressException once the retries run out", () =>
    Effect.gen(function* () {
      const calls = yield* Ref.make<ReadonlyArray<MutexCall>>([]);
      const redis = yield* fakeRedis({ calls, heldAttempts: Number.POSITIVE_INFINITY });

      const fiber = yield* acquireGenerationLock("conversation-1").pipe(
        Effect.provide(redis),
        Effect.exit,
        Effect.fork,
      );
      yield* TestClock.adjust("1 minute");
      const exit = yield* Fiber.join(fiber);

      expect(exit).toStrictEqual(
        Exit.fail(
          new GenerationInProgressException({
            message: "A generation is already running for this conversation.",
          }),
        ),
      );
      expect((yield* Ref.get(calls)).length).toBe(21);
    }),
  );

  it.effect("releases the lock when handing it over fails", () =>
    Effect.gen(function* () {
      const calls = yield* Ref.make<ReadonlyArray<MutexCall>>([]);
      const redis = yield* fakeRedis({ calls, heldAttempts: 0, passLockFails: true });

      const exit = yield* acquireGenerationLock("conversation-1").pipe(
        Effect.provide(redis),
        Effect.exit,
      );

      expect(Exit.isFailure(exit)).toBe(true);
      expect((yield* Ref.get(calls)).map(({ operation }) => operation)).toStrictEqual([
        "lock",
        "passLock",
        "unlock",
      ]);
    }),
  );
});
