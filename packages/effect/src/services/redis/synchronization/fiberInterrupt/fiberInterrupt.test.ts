import type { RedisSynchronizationAdapter } from "#services/redis/synchronization/types";
import { describe, expect, it } from "@effect/vitest";
import { Deferred, Effect, Fiber, Logger, Mailbox, Option } from "effect";
import { redisConnectionError } from "#services/redis/errors";
import { makeRedisFiberInterrupt } from "#services/redis/synchronization/fiberInterrupt/index";

describe("RedisFiberInterrupt watcher", () => {
  it.effect("logs and detaches a watcher whose live mailbox reader fails", () =>
    Effect.gen(function* () {
      const failReader = yield* Deferred.make<void>();
      const logged = yield* Deferred.make<void>();
      const registered = yield* Deferred.make<void>();

      const logs: unknown[] = [];
      const error = redisConnectionError("Reader unavailable.", new Error("offline"));
      const adapter: RedisSynchronizationAdapter = {
        atomicTransition: () => Effect.die("Unexpected signal transition."),
        mailbox: <A>() => ({
          attach: Effect.gen(function* () {
            const mailbox = yield* Mailbox.make<A, typeof error>();

            yield* failReader.pipe(Effect.andThen(mailbox.fail(error)), Effect.forkScoped);
            return mailbox;
          }),
        }),
      };
      const logger = Logger.replace(
        Logger.defaultLogger,
        Logger.make(({ message }) => {
          logs.push(message);
          Deferred.unsafeDone(logged, Effect.void);
        }),
      );
      const interrupt = makeRedisFiberInterrupt(adapter, "watcher-failure");
      const target = yield* Effect.never.pipe(Effect.fork);

      const registration = yield* Effect.scoped(
        Effect.gen(function* () {
          yield* interrupt.attachFiber(target);
          yield* Deferred.succeed(registered, undefined);
          return yield* Effect.never;
        }),
      ).pipe(Effect.provide(logger), Effect.fork);

      yield* Deferred.await(registered);
      yield* Deferred.succeed(failReader, undefined);
      yield* Deferred.await(logged);

      expect(logs).toHaveLength(1);
      expect(JSON.stringify(logs[0])).toContain(
        "Redis fiber interrupt watcher failed; detaching it.",
      );
      expect(Option.isNone(yield* Fiber.poll(registration))).toBe(true);
      expect(Option.isNone(yield* Fiber.poll(target))).toBe(true);

      yield* Fiber.interrupt(registration);
      yield* Fiber.interrupt(target);
    }),
  );
});
