import { describe, expect, it } from "@effect/vitest";
import { RedisTestLayer } from "@reintersect/effect/test";
import { Deferred, Effect, Exit, Fiber, Layer, Option } from "effect";
import { beforeEach, vi } from "vitest";
import { CreateQueueError } from "#exports/errors/index";
import { BackgroundJobs } from "./backgroundJobs";

const queues = vi.hoisted(
  () =>
    [
      { client: vi.fn(), close: vi.fn<() => Promise<void>>() },
      { client: vi.fn(), close: vi.fn<() => Promise<void>>() },
      { client: vi.fn(), close: vi.fn<() => Promise<void>>() },
    ] as const,
);

vi.mock("#jobDefinitionsList", async () => {
  const { Effect: MockEffect } = await import("effect");

  return {
    jobDefinitions: queues.map(({ client }, index) => ({
      id: `lifecycle-${index}`,
      client: MockEffect.suspend(client),
    })),
  };
});

const TestLayer = BackgroundJobs.DefaultWithoutDependencies.pipe(Layer.provide(RedisTestLayer));

beforeEach(() => {
  queues.forEach(({ client, close }) => {
    close.mockReset().mockResolvedValue(undefined);
    client.mockReset().mockReturnValue(Effect.succeed({ close }));
  });
});

describe("BackgroundJobs queue lifecycle", () => {
  it.effect("closes every acquired queue once on successful scope release", () =>
    Effect.gen(function* () {
      yield* BackgroundJobs.pipe(Effect.provide(TestLayer));

      queues.forEach(({ close }) => {
        expect(close).toHaveBeenCalledTimes(1);
      });
    }),
  );

  it.effect("closes every queue while preserving a consumer failure", () =>
    Effect.gen(function* () {
      const exit = yield* BackgroundJobs.pipe(
        Effect.zipRight(Effect.fail("consumer failed")),
        Effect.provide(TestLayer),
        Effect.exit,
      );

      expect(exit).toEqual(Exit.fail("consumer failed"));
      queues.forEach(({ close }) => {
        expect(close).toHaveBeenCalledTimes(1);
      });
    }),
  );

  it.effect("closes every queue when its consumer is interrupted", () =>
    Effect.gen(function* () {
      const ready = yield* Deferred.make<void>();

      const fiber = yield* BackgroundJobs.pipe(
        Effect.zipRight(Deferred.succeed(ready, undefined)),
        Effect.zipRight(Effect.never),
        Effect.provide(TestLayer),
        Effect.fork,
      );

      yield* Deferred.await(ready);
      const exit = yield* Fiber.interrupt(fiber);

      expect(Exit.isInterrupted(exit)).toBe(true);
      queues.forEach(({ close }) => {
        expect(close).toHaveBeenCalledTimes(1);
      });
    }),
  );

  it.effect("releases acquired queues when a later acquisition fails", () =>
    Effect.gen(function* () {
      const failure = new CreateQueueError({ originalError: Option.none() });
      queues[1].client.mockReturnValue(Effect.fail(failure));
      const exit = yield* BackgroundJobs.pipe(Effect.provide(TestLayer), Effect.exit);

      expect(exit).toEqual(Exit.fail(failure));
      expect(queues[0].close).toHaveBeenCalledTimes(1);
      expect(queues[1].close).not.toHaveBeenCalled();
      expect(queues[2].client).not.toHaveBeenCalled();
    }),
  );

  it.effect("continues cleanup when one queue fails to close", () =>
    Effect.gen(function* () {
      queues[2].close.mockRejectedValueOnce(new Error("close failed"));
      const exit = yield* BackgroundJobs.pipe(
        Effect.zipRight(Effect.fail("consumer failed")),
        Effect.provide(TestLayer),
        Effect.exit,
      );

      expect(exit).toEqual(Exit.fail("consumer failed"));
      queues.forEach(({ close }) => {
        expect(close).toHaveBeenCalledTimes(1);
      });
    }),
  );
});
