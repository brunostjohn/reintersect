import { describe, expect, it } from "@effect/vitest";
import {
  Array,
  Cause,
  Duration,
  Effect,
  Exit,
  Fiber,
  Logger,
  LogLevel,
  Option,
  Ref,
  Runtime,
  TestClock,
} from "effect";
import { RedisClientService } from "#services/redis";
import { CONNECT_WAKE_CHANNEL, CONNECT_WAKE_TIMEOUT, wakeConnectDrain } from "./wake";

interface Published {
  readonly channel: string;
  readonly message: string;
}

interface Warning {
  readonly message: unknown;
  readonly cause: string;
}

const warningLogger = () => {
  const warnings: Warning[] = [];
  const layer = Logger.replace(
    Logger.defaultLogger,
    Logger.make(({ logLevel, message, cause }) => {
      if (LogLevel.greaterThanEqual(logLevel, LogLevel.Warning)) {
        warnings.push({ message, cause: Cause.pretty(cause, { renderErrorCause: true }) });
      }
    }),
  );

  return { warnings, layer };
};

const withRedis =
  (client: unknown) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.provideService(effect, RedisClientService, client as never);

const UNUSABLE_CLIENTS = [
  { fault: "has no connection", client: {} },
  {
    fault: "throws on publish",
    client: {
      getConnection: {
        publish: () => {
          throw new Error("Redis is gone");
        },
      },
    },
  },
  {
    fault: "rejects the publish",
    client: { getConnection: { publish: () => Promise.reject(new Error("Redis is gone")) } },
  },
] as const;

describe("wakeConnectDrain", () => {
  it.effect("publishes one message on the wake channel over the shared connection", () => {
    const logger = warningLogger();

    return Effect.gen(function* () {
      const published = yield* Ref.make<ReadonlyArray<Published>>([]);
      const runtime = yield* Effect.runtime();

      yield* wakeConnectDrain.pipe(
        withRedis({
          getConnection: {
            publish: (channel: string, message: string) =>
              Ref.update(published, Array.append({ channel, message })).pipe(
                Effect.as(1),
                Runtime.runPromise(runtime),
              ),
          },
          subscribe: () => Effect.dieMessage("A wake opens no subscription"),
        }),
      );

      expect(yield* Ref.get(published)).toStrictEqual([
        { channel: CONNECT_WAKE_CHANNEL, message: "wake" },
      ]);
      expect(logger.warnings).toStrictEqual([]);
    }).pipe(Effect.provide(logger.layer));
  });

  it.effect("does nothing where no Redis is provided", () => {
    const logger = warningLogger();

    return Effect.gen(function* () {
      const exit = yield* Effect.exit(wakeConnectDrain);

      expect(Exit.isSuccess(exit)).toBe(true);
      expect(logger.warnings).toStrictEqual([]);
    }).pipe(Effect.provide(logger.layer));
  });

  it.effect.each(UNUSABLE_CLIENTS)(
    "succeeds with one warning when the Redis client $fault",
    ({ client }) => {
      const logger = warningLogger();

      return Effect.gen(function* () {
        const exit = yield* Effect.exit(wakeConnectDrain.pipe(withRedis(client)));

        expect(Exit.isSuccess(exit)).toBe(true);
        expect(logger.warnings).toHaveLength(1);
        expect(logger.warnings[0]?.message).toStrictEqual(["Connect wake failed"]);
      }).pipe(Effect.provide(logger.layer));
    },
  );

  it.effect("names the failure it swallowed", () => {
    const logger = warningLogger();

    return Effect.gen(function* () {
      yield* wakeConnectDrain.pipe(
        withRedis({
          getConnection: { publish: () => Promise.reject(new Error("Redis is gone")) },
        }),
      );

      expect(logger.warnings[0]?.cause).toContain("Redis is gone");
    }).pipe(Effect.provide(logger.layer));
  });

  it.effect("gives up on a publish that never resolves once its bound has passed", () => {
    const logger = warningLogger();

    return Effect.gen(function* () {
      const wake = yield* Effect.fork(
        wakeConnectDrain.pipe(
          withRedis({
            getConnection: { publish: () => new Promise<number>(() => undefined) },
          }),
        ),
      );

      yield* TestClock.adjust(Duration.subtract(CONNECT_WAKE_TIMEOUT, Duration.millis(1)));

      const beforeTheBound = yield* Fiber.poll(wake);

      yield* TestClock.adjust(Duration.millis(1));

      const exit = yield* Fiber.await(wake);

      expect(Option.isNone(beforeTheBound)).toBe(true);
      expect(Exit.isSuccess(exit)).toBe(true);
      expect(logger.warnings).toHaveLength(1);
      expect(logger.warnings[0]?.cause).toContain("TimeoutException");
    }).pipe(Effect.provide(logger.layer));
  });
});
