import type { Scope } from "effect";
import type Redis from "ioredis";
import type { RedisTest } from "./state";
import { randomUUID } from "node:crypto";
import { Array, Chunk, Effect, Fiber, Mailbox, Option, Schema, Stream } from "effect";
import { RedisClientService } from "#services/redis";
import { RedisTestLayer } from "./layer";

export class RedisFixturePromiseError extends Schema.TaggedError<RedisFixturePromiseError>()(
  "RedisFixturePromiseError",
  { message: Schema.String },
) {}

export const runRedisConnectionCommand = Effect.fn("redis.fixture.test.runCommand")(function* <A>(
  command: () => Promise<A>,
) {
  return yield* Effect.tryPromise({
    try: command,
    catch: (error) =>
      new RedisFixturePromiseError({
        message: error instanceof Error ? error.message : "The Redis command failed.",
      }),
  });
});

export const redisFixtureTest = Effect.fn("redis.fixture.test.provide")(
  <A, E>(effect: Effect.Effect<A, E, RedisClientService | RedisTest | Scope.Scope>) =>
    effect.pipe(Effect.provide(RedisTestLayer), Effect.scoped),
);

export class RedisTestCommandError extends Schema.TaggedError<RedisTestCommandError>()(
  "RedisTestCommandError",
  { message: Schema.String },
) {}

export const runRedisCommand = Effect.fn("redis.test.runCommand")(function* <A>(
  command: (redis: Redis) => Promise<A>,
) {
  const redis = yield* RedisClientService;

  return yield* Effect.tryPromise({
    try: () => command(redis.getConnection),
    catch: (error) =>
      new RedisTestCommandError({
        message: error instanceof Error ? error.message : "The Redis command failed.",
      }),
  });
});

interface ObserveRedisPublicationsOptions<A, E, R> {
  readonly operation: Effect.Effect<A, E, R>;
}

interface MonitoredRedisCommand {
  readonly arguments: ReadonlyArray<string>;
  readonly database: number;
}

export const observeRedisPublications = Effect.fn("redis.test.observePublications")(function* <
  A,
  E,
  R,
>({ operation }: ObserveRedisPublicationsOptions<A, E, R>) {
  return yield* Effect.scoped(
    Effect.gen(function* () {
      const redis = yield* RedisClientService;

      const monitor = yield* Effect.acquireRelease(
        Effect.tryPromise({
          try: () => redis.getConnection.monitor(),
          catch: (error) =>
            new RedisTestCommandError({
              message: error instanceof Error ? error.message : "Redis monitor failed.",
            }),
        }),
        (connection) => Effect.sync(() => connection.disconnect()),
      );
      const mailbox = yield* Mailbox.make<MonitoredRedisCommand>();
      const database = redis.getConnection.options.db ?? 0;
      const onCommand = (
        _time: string,
        commandArguments: ReadonlyArray<string>,
        _source: string,
        commandDatabase: string,
      ) => mailbox.unsafeOffer({ arguments: commandArguments, database: Number(commandDatabase) });
      const sentinel = randomUUID();
      const sentinelKey = `redis-test-sentinel:${sentinel}`;

      monitor.on("monitor", onCommand);
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => monitor.off("monitor", onCommand)).pipe(
          Effect.zipRight(mailbox.shutdown),
          Effect.asVoid,
        ),
      );

      const publications = yield* Stream.runCollect(
        Stream.takeUntil(
          Stream.filter(Mailbox.toStream(mailbox), (command) => command.database === database),
          ({ arguments: [command, key, value] }) =>
            command?.toLowerCase() === "set" && key === sentinelKey && value === sentinel,
        ),
      ).pipe(Effect.fork);

      const result = yield* operation;
      yield* runRedisCommand((connection) => connection.set(sentinelKey, sentinel));

      const commands = Chunk.toReadonlyArray(yield* Fiber.join(publications));
      yield* runRedisCommand((connection) => connection.del(sentinelKey));

      const observed = Array.filterMap(commands, ({ arguments: [command, channel, message] }) =>
        command?.toLowerCase() === "publish" && channel !== undefined && message !== undefined
          ? Option.some({ channel, message })
          : Option.none(),
      );

      return { result, publications: observed };
    }),
  );
});
