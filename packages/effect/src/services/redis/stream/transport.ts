import type Redis from "ioredis";
import type { RedisError } from "#errors/index";
import { Effect } from "effect";
import { redisConnectionError } from "#services/redis/errors";

export type RawRedisStreamEntry = [id: string, fields: string[]];
export type RawRedisStreamReadResult = [key: string, entries: RawRedisStreamEntry[]][] | null;

export interface RedisStreamTransportReadOptions {
  readonly streams: ReadonlyArray<{ readonly key: string; readonly after: string }>;
  readonly count?: number;
  readonly blockMilliseconds?: number;
}

export interface RedisStreamTransportRangeOptions {
  readonly key: string;
  readonly start: string;
  readonly end: string;
  readonly count?: number;
}

export interface RedisStreamTransportReader {
  readonly exists: (key: string) => Effect.Effect<boolean, RedisError>;
  readonly xread: (
    options: RedisStreamTransportReadOptions,
  ) => Effect.Effect<RawRedisStreamReadResult, RedisError>;
  readonly xrange: (
    options: RedisStreamTransportRangeOptions,
  ) => Effect.Effect<ReadonlyArray<RawRedisStreamEntry>, RedisError>;
}

export interface RedisStreamTransportEvalOptions {
  readonly script: string;
  readonly key: string;
  readonly arguments: ReadonlyArray<string>;
}

export interface RedisStreamTransportAddOptions {
  readonly key: string;
  readonly id: string;
  readonly fields: ReadonlyArray<string>;
}

const redisEffect = <A>(
  message: string,
  operation: (signal: AbortSignal) => Promise<A>,
): Effect.Effect<A, RedisError> =>
  Effect.tryPromise({
    try: operation,
    catch: (error) => redisConnectionError(message, error),
  });

const readFromRedis = (redis: Redis, options: RedisStreamTransportReadOptions) => {
  const arguments_ = [
    ...options.streams.map(({ key }) => key),
    ...options.streams.map(({ after }) => after),
  ];

  if (options.count !== undefined && options.blockMilliseconds !== undefined)
    return redis.xread(
      "COUNT",
      options.count,
      "BLOCK",
      options.blockMilliseconds,
      "STREAMS",
      ...arguments_,
    );

  if (options.count !== undefined)
    return redis.xread("COUNT", options.count, "STREAMS", ...arguments_);

  if (options.blockMilliseconds !== undefined)
    return redis.xread("BLOCK", options.blockMilliseconds, "STREAMS", ...arguments_);

  return redis.xread("STREAMS", ...arguments_);
};

/** Dropping the socket is the only way to cancel a blocking XREAD that ioredis has already sent. */
const interruptibleRead = (
  redis: Redis,
  signal: AbortSignal,
  options: RedisStreamTransportReadOptions,
) => {
  const disconnect = () => redis.disconnect();
  signal.addEventListener("abort", disconnect, { once: true });
  if (signal.aborted) disconnect();

  return readFromRedis(redis, options).finally(() =>
    signal.removeEventListener("abort", disconnect),
  );
};

const rangeFromRedis = (
  redis: Redis,
  reverse: boolean,
  options: RedisStreamTransportRangeOptions,
) => {
  if (reverse)
    return options.count === undefined
      ? redis.xrevrange(options.key, options.start, options.end)
      : redis.xrevrange(options.key, options.start, options.end, "COUNT", options.count);

  return options.count === undefined
    ? redis.xrange(options.key, options.start, options.end)
    : redis.xrange(options.key, options.start, options.end, "COUNT", options.count);
};

const makeReader = (redis: Redis, interruptible: boolean): RedisStreamTransportReader => ({
  exists: Effect.fn("RedisClientService.stream.transport.exists")((key: string) =>
    redisEffect("Failed to inspect a Redis stream.", () => redis.exists(key)).pipe(
      Effect.map((exists) => exists > 0),
    ),
  ),
  xread: Effect.fn("RedisClientService.stream.transport.xread")((options) =>
    redisEffect("Failed to read Redis streams.", (signal) =>
      interruptible ? interruptibleRead(redis, signal, options) : readFromRedis(redis, options),
    ),
  ),
  xrange: Effect.fn("RedisClientService.stream.transport.xrange")((options) =>
    redisEffect("Failed to read a Redis stream range.", () =>
      rangeFromRedis(redis, false, options),
    ),
  ),
});

export const makeRedisStreamTransport = (redis: Redis) => {
  const shared = makeReader(redis, false);
  /**
   * A blocking XREAD occupies its connection for the whole block, so it gets a dedicated one and
   * the caller's scope decides how long to hold it. Release uses `disconnect` rather than the
   * graceful `quit` this repo uses elsewhere, because `quit` waits for in-flight commands and a
   * blocking read has no bounded completion.
   */
  const reader = Effect.acquireRelease(
    Effect.try({
      try: () => {
        const connection = redis.duplicate();
        return {
          connection,
          reader: makeReader(connection, true),
        };
      },
      catch: (error) => redisConnectionError("Failed to create a Redis stream reader.", error),
    }),
    ({ connection }) => Effect.sync(() => connection.disconnect()),
  ).pipe(Effect.map(({ reader: scopedReader }) => scopedReader));

  return {
    ...shared,
    reader,
    eval: Effect.fn("RedisClientService.stream.transport.eval")(
      (options: RedisStreamTransportEvalOptions) =>
        redisEffect("Failed to evaluate a Redis stream script.", () =>
          redis.eval(options.script, 1, options.key, ...options.arguments),
        ),
    ),
    pexpire: Effect.fn("RedisClientService.stream.transport.pexpire")(
      (key: string, milliseconds: number) =>
        redisEffect("Failed to expire a Redis stream.", () =>
          redis.pexpire(key, milliseconds),
        ).pipe(Effect.map((result) => result > 0)),
    ),
    xadd: Effect.fn("RedisClientService.stream.transport.xadd")(
      (options: RedisStreamTransportAddOptions) =>
        redisEffect("Failed to append to a Redis stream.", () =>
          redis.xadd(options.key, options.id, ...options.fields),
        ),
    ),
    xdel: Effect.fn("RedisClientService.stream.transport.xdel")(
      (key: string, ids: ReadonlyArray<string>) =>
        ids.length === 0
          ? Effect.succeed(0)
          : redisEffect("Failed to delete Redis stream entries.", () => redis.xdel(key, ...ids)),
    ),
    xlen: Effect.fn("RedisClientService.stream.transport.xlen")((key: string) =>
      redisEffect("Failed to read a Redis stream length.", () => redis.xlen(key)),
    ),
    xrevrange: Effect.fn("RedisClientService.stream.transport.xrevrange")(
      (options: RedisStreamTransportRangeOptions) =>
        redisEffect("Failed to read a Redis stream reverse range.", () =>
          rangeFromRedis(redis, true, options),
        ),
    ),
    xtrim: Effect.fn("RedisClientService.stream.transport.xtrim")(
      (key: string, maxLength: number, approximate: boolean) =>
        redisEffect("Failed to trim a Redis stream.", () =>
          approximate
            ? redis.xtrim(key, "MAXLEN", "~", maxLength)
            : redis.xtrim(key, "MAXLEN", "=", maxLength),
        ),
    ),
  };
};

export type RedisStreamTransport = ReturnType<typeof makeRedisStreamTransport>;
