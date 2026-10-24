import { describe, expect, it } from "@effect/vitest";
import {
  MutexLockAlreadyHeldError,
  RedisError,
  RedisGenericCause,
} from "@reintersect/effect/errors";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Effect, Exit, Layer, Ref } from "effect";
import {
  CircleAgentThreadBusyError,
  circleAgentThreadLockId,
  circleAgentUnpromptedLockId,
  holdCircleAgentThreadLock,
  holdCircleAgentUnpromptedLock,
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

describe("circleAgentUnpromptedLockId", () => {
  it("keys unprompted turns apart from the person thread lock on the same conversation", () => {
    expect(circleAgentUnpromptedLockId("post-1")).toBe("circle-agent-unprompted:post-1");
    expect(circleAgentUnpromptedLockId("post-1")).not.toBe(
      circleAgentThreadLockId({ postId: "post-1", threadRootId: null }),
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

  it.effect(
    "fails with CircleAgentThreadBusyError at once while another turn holds the thread",
    () =>
      Effect.gen(function* () {
        const events = yield* Ref.make<ReadonlyArray<LockEvent>>([]);
        const redis = yield* fakeRedis({ events, heldAttempts: Number.POSITIVE_INFINITY });

        const exit = yield* holdCircleAgentThreadLock(THREAD).pipe(
          Effect.scoped,
          Effect.provide(redis),
          Effect.exit,
        );

        expect(exit).toStrictEqual(Exit.fail(new CircleAgentThreadBusyError(THREAD)));
        expect(yield* Ref.get(events)).toEqual(["attempt"]);
      }),
  );

  it.effect("lets a Redis failure through instead of reporting the thread busy", () =>
    Effect.gen(function* () {
      const events = yield* Ref.make<ReadonlyArray<LockEvent>>([]);
      const redis = yield* fakeRedis({ events, heldAttempts: 0, redisFails: true });

      const exit = yield* holdCircleAgentThreadLock(THREAD).pipe(
        Effect.scoped,
        Effect.provide(redis),
        Effect.exit,
      );

      expect(Exit.isFailure(exit)).toBe(true);
      expect(exit).not.toStrictEqual(Exit.fail(new CircleAgentThreadBusyError(THREAD)));
      expect(yield* Ref.get(events)).toEqual(["attempt"]);
    }),
  );
});

describe("holdCircleAgentUnpromptedLock", () => {
  it.effect("reports the conversation busy while another unprompted turn holds it", () =>
    Effect.gen(function* () {
      const events = yield* Ref.make<ReadonlyArray<LockEvent>>([]);
      const redis = yield* fakeRedis({ events, heldAttempts: Number.POSITIVE_INFINITY });

      const exit = yield* holdCircleAgentUnpromptedLock("post-1").pipe(
        Effect.scoped,
        Effect.provide(redis),
        Effect.exit,
      );

      expect(exit).toStrictEqual(
        Exit.fail(new CircleAgentThreadBusyError({ postId: "post-1", threadRootId: null })),
      );
    }),
  );
});
