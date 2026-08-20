import type {
  RedisStreamAddOptions,
  RedisStreamDeleteOptions,
  RedisStreamEntry,
  RedisStreamRangeOptions,
  RedisStreamReadOptions,
  RedisStreamReadResult,
  RedisStreamTrimOptions,
} from "#services/redis/streamTypes";
import type {
  RawRedisStreamEntry,
  RawRedisStreamReadResult,
  RedisStreamTransport,
} from "./transport";
import { Array, Duration, Effect, Option } from "effect";
import { redisConnectionError } from "#services/redis/errors";

const fieldsFromRedis = (fields: ReadonlyArray<string>) =>
  Object.fromEntries(
    Array.makeBy(Math.floor(fields.length / 2), (index) => [
      fields[index * 2] ?? "",
      fields[index * 2 + 1] ?? "",
    ]),
  );

const entryFromRedis = ([id, fields]: RawRedisStreamEntry): RedisStreamEntry => ({
  id,
  fields: fieldsFromRedis(fields),
});

const readResultsFromRedis = (result: RawRedisStreamReadResult) =>
  Option.fromNullable(result).pipe(
    Option.map(
      Array.map(
        ([key, entries]): RedisStreamReadResult => ({
          key,
          entries: Array.map(entries, entryFromRedis),
        }),
      ),
    ),
    Option.getOrElse((): ReadonlyArray<RedisStreamReadResult> => []),
  );

const fieldsToRedis = (fields: Readonly<Record<string, string>>) =>
  Array.flatMap(Object.entries(fields), ([field, value]) => [field, value]);

/**
 * An unbounded block would hold the reader's connection forever, so it is rejected as a caller
 * bug rather than surfaced as a Redis failure — the same way an invalid mailbox TTL is treated.
 */
const resolveBlockMilliseconds = (
  block: RedisStreamReadOptions["block"],
): Effect.Effect<Option.Option<number>> => {
  if (block === undefined) return Effect.succeedNone;

  const duration = Duration.decode(block);
  const milliseconds = Duration.toMillis(duration);

  if (!Duration.isFinite(duration) || milliseconds <= 0)
    return Effect.die(
      new Error("Redis XREAD block duration must be finite and greater than zero."),
    );

  return Effect.succeedSome(Math.ceil(milliseconds));
};

const resolveRange = (options: RedisStreamRangeOptions, reverse: boolean) => ({
  key: options.key,
  start: options.start ?? (reverse ? "+" : "-"),
  end: options.end ?? (reverse ? "-" : "+"),
  count: options.count,
});

export const makeRedisStreamCommands = (transport: RedisStreamTransport) => {
  const xadd = Effect.fn("RedisClientService.stream.xadd")(function* (
    options: RedisStreamAddOptions,
  ) {
    const id = yield* transport.xadd({
      key: options.key,
      id: options.id ?? "*",
      fields: fieldsToRedis(options.fields),
    });

    return yield* Option.fromNullable(id).pipe(
      Option.match({
        onNone: () =>
          Effect.fail(redisConnectionError("Redis did not append the stream entry.", id)),
        onSome: Effect.succeed,
      }),
    );
  });

  const xread = Effect.fn("RedisClientService.stream.xread")((options: RedisStreamReadOptions) => {
    if (options.streams.length === 0) return Effect.succeed([]);

    return resolveBlockMilliseconds(options.block).pipe(
      Effect.flatMap(
        Option.match({
          onNone: () =>
            transport
              .xread({ streams: options.streams, count: options.count })
              .pipe(Effect.map(readResultsFromRedis)),
          onSome: (blockMilliseconds) =>
            transport.reader.pipe(
              Effect.using((reader) =>
                reader
                  .xread({ streams: options.streams, count: options.count, blockMilliseconds })
                  .pipe(Effect.map(readResultsFromRedis)),
              ),
            ),
        }),
      ),
    );
  });

  return {
    xadd,
    xread,
    xrange: Effect.fn("RedisClientService.stream.xrange")((options: RedisStreamRangeOptions) =>
      transport.xrange(resolveRange(options, false)).pipe(Effect.map(Array.map(entryFromRedis))),
    ),
    xrevrange: Effect.fn("RedisClientService.stream.xrevrange")(
      (options: RedisStreamRangeOptions) =>
        transport
          .xrevrange(resolveRange(options, true))
          .pipe(Effect.map(Array.map(entryFromRedis))),
    ),
    xlen: Effect.fn("RedisClientService.stream.xlen")((key: string) => transport.xlen(key)),
    xdel: Effect.fn("RedisClientService.stream.xdel")(({ key, ids }: RedisStreamDeleteOptions) =>
      transport.xdel(key, ids),
    ),
    xtrim: Effect.fn("RedisClientService.stream.xtrim")(
      ({ key, maxLength, approximate = false }: RedisStreamTrimOptions) =>
        transport.xtrim(key, maxLength, approximate),
    ),
  };
};
