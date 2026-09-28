import { describe, expect, it } from "@effect/vitest";
import {
  MutexLockAlreadyHeldError,
  RedisError,
  RedisGenericCause,
} from "@reintersect/effect/errors";
import { RedisClientService } from "@reintersect/effect/services";
import { Effect, Exit, Fiber, Layer, Ref, TestClock } from "effect";
import {
  CircleAgentThreadBusyError,
  circleAgentThreadLockId,
  holdCircleAgentThreadLock,
} from "./threadLock";

type LockEvent = "attempt" | "released";

type LockFailure = RedisError | MutexLockAlreadyHeldError;

interface FakeMutexOptions {
  readonly events: Ref.Ref<ReadonlyArray<LockEvent>>;
  readonly heldAttempts: number;
  readonly redisFails?: boolean;
}

const redisFailure = () =>
  new RedisError({
    cause: new RedisGenericCause({ originalError: new Error("down"), message: "lock failed" }),
  });

const fakeRedis = ({ events, heldAttempts, redisFails = false }: FakeMutexOptions) =>
  Effect.gen(function* () {
    const attempts = yield* Ref.make(0);
    const record = (event: LockEvent) => Ref.update(events, (existing) => [...existing, event]);

    return Layer.succeed(RedisClientService, {
      synchronizedMutex: (id: string) => ({
        lock: Effect.acquireRelease(
          Ref.getAndUpdate(attempts, (count) => count + 1).pipe(
            Effect.tap(() => record("attempt")),
            Effect.flatMap((count): Effect.Effect<void, LockFailure> => {
              if (redisFails) return Effect.fail(redisFailure());
              if (count < heldAttempts) {
                return Effect.fail(new MutexLockAlreadyHeldError({ id, message: "held" }));
              }
              return Effect.void;
            }),
          ),
          () => record("released"),
        ),
      }),
    } as never);
  });

const THREAD = { postId: "post-1", threadRootId: "reply-root" };

describe("circleAgentThreadLockId", () => {
  it("keys the lock on the conversation and its thread, with a fixed word at the top level", () => {
    expect(circleAgentThreadLockId(THREAD)).toBe("circle-agent-thread:post-1:reply-root");
    expect(circleAgentThreadLockId({ postId: "post-1", threadRootId: null })).toBe(
      "circle-agent-thread:post-1:top",
    );
  });
});

describe("holdCircleAgentThreadLock", () => {
  it.effect("holds the lock until its scope closes", () =>
    Effect.gen(function* () {
      const events = yield* Ref.make<ReadonlyArray<LockEvent>>([]);
      const redis = yield* fakeRedis({ events, heldAttempts: 0 });

      yield* Effect.scoped(
        Effect.gen(function* () {
          yield* holdCircleAgentThreadLock(THREAD);

          expect(yield* Ref.get(events)).toEqual(["attempt"]);
        }),
      ).pipe(Effect.provide(redis));

      expect(yield* Ref.get(events)).toEqual(["attempt", "released"]);
    }),
  );

  it.effect("waits while another turn holds the thread", () =>
    Effect.gen(function* () {
      const events = yield* Ref.make<ReadonlyArray<LockEvent>>([]);
      const redis = yield* fakeRedis({ events, heldAttempts: 3 });

      const fiber = yield* holdCircleAgentThreadLock(THREAD).pipe(
        Effect.scoped,
        Effect.provide(redis),
        Effect.fork,
      );
      yield* TestClock.adjust("5 seconds");
      yield* Fiber.join(fiber);

      expect(yield* Ref.get(events)).toEqual([
        "attempt",
        "attempt",
        "attempt",
        "attempt",
        "released",
      ]);
    }),
  );

  it.effect("fails with CircleAgentThreadBusyError once the bounded wait runs out", () =>
    Effect.gen(function* () {
      const events = yield* Ref.make<ReadonlyArray<LockEvent>>([]);
      const redis = yield* fakeRedis({ events, heldAttempts: Number.POSITIVE_INFINITY });

      const fiber = yield* holdCircleAgentThreadLock(THREAD).pipe(
        Effect.scoped,
        Effect.provide(redis),
        Effect.exit,
        Effect.fork,
      );
      yield* TestClock.adjust("2 minutes");
      const exit = yield* Fiber.join(fiber);

      expect(exit).toStrictEqual(Exit.fail(new CircleAgentThreadBusyError(THREAD)));
      expect((yield* Ref.get(events)).length).toBe(61);
    }),
  );

  it.effect("does not retry a Redis failure", () =>
    Effect.gen(function* () {
      const events = yield* Ref.make<ReadonlyArray<LockEvent>>([]);
      const redis = yield* fakeRedis({ events, heldAttempts: 0, redisFails: true });

      const exit = yield* holdCircleAgentThreadLock(THREAD).pipe(
        Effect.scoped,
        Effect.provide(redis),
        Effect.exit,
      );

      expect(Exit.isFailure(exit)).toBe(true);
      expect(yield* Ref.get(events)).toEqual(["attempt"]);
    }),
  );
});
