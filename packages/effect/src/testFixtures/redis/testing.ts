import type Redis from "ioredis";
import { randomUUID } from "node:crypto";
import { Array, Chunk, Effect, Exit, Fiber, Mailbox, Option, Schema, Stream } from "effect";
import { RedisClientService } from "#services/redis";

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

const MONITOR_STARTUP_QUEUE_ERROR = "Command queue state error.";

interface AcquireRedisMonitorOptions {
  readonly onRuntimeError: (error: unknown) => void;
  readonly redis: Redis;
}

const acquireRedisMonitor = ({ onRuntimeError, redis }: AcquireRedisMonitorOptions) =>
  Effect.acquireRelease(
    Effect.tryPromise({
      try: (signal) =>
        new Promise<Redis>((resolve, reject) => {
          const monitor = redis.duplicate({ monitor: true });
          const removeStartupListeners = () => {
            monitor.off("error", onStartupError);
            monitor.off("monitoring", onMonitoring);
            signal.removeEventListener("abort", onAbort);
          };
          const onMonitoring = () => {
            removeStartupListeners();
            monitor.on("error", onRuntimeError);
            resolve(monitor);
          };
          const onStartupError = (error: unknown) => {
            if (error instanceof Error && error.message.startsWith(MONITOR_STARTUP_QUEUE_ERROR)) {
              return;
            }

            removeStartupListeners();
            monitor.disconnect();
            reject(error);
          };
          const onAbort = () => {
            removeStartupListeners();
            monitor.disconnect();
            reject(signal.reason);
          };

          monitor.once("monitoring", onMonitoring);
          monitor.on("error", onStartupError);
          signal.addEventListener("abort", onAbort, { once: true });
        }),
      catch: (error) =>
        new RedisTestCommandError({
          message: error instanceof Error ? error.message : "Redis monitor failed.",
        }),
    }),
    (monitor) =>
      Effect.sync(() => {
        monitor.off("error", onRuntimeError);
        monitor.disconnect();
      }),
  );

export const observeRedisPublications = Effect.fn("redis.test.observePublications")(function* <
  A,
  E,
  R,
>({ operation }: ObserveRedisPublicationsOptions<A, E, R>) {
  return yield* Effect.scoped(
    Effect.gen(function* () {
      const redis = yield* RedisClientService;

      const mailbox = yield* Mailbox.make<MonitoredRedisCommand, RedisTestCommandError>();
      const onRuntimeError = (error: unknown) =>
        mailbox.unsafeDone(
          Exit.fail(
            new RedisTestCommandError({
              message: error instanceof Error ? error.message : "Redis monitor failed.",
            }),
          ),
        );
      const monitor = yield* acquireRedisMonitor({
        onRuntimeError,
        redis: redis.getConnection,
      });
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
